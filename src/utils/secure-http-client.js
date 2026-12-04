/**
 * HTTPS-only fetch with an overall deadline, bounded retries, a response size cap and optional
 * checksum or structure verification. Redirects are refused, not followed (docs/security.md).
 * Native fetch validates certificates strictly by default.
 */

import crypto from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { HttpError, errorCode, errorMessage } from '../errors.js';

/**
 * @typedef {object} FetchOptions
 * @property {number} timeoutMs - Deadline for one attempt, body included
 * @property {number} retries - Attempts after the first, for transient failures
 * @property {number} retryDelayMs - Base delay between attempts; attempt N waits N times this
 * @property {number} maxResponseBytes - Largest response body accepted
 * @property {string} [expectedChecksum] - SHA-256 the raw body must match
 * @property {(body: unknown) => boolean} [verifyStructure] - Returns false to reject a parsed JSON body
 */

const BYTES_PER_MIB = 1024 * 1024;

/** @type {Readonly<FetchOptions>} */
const DEFAULT_FETCH_OPTIONS = Object.freeze({
  timeoutMs: 30_000,
  retries: 2,
  retryDelayMs: 1_000,
  maxResponseBytes: 5 * BYTES_PER_MIB,
});

// Client errors that will not change on retry
const PERMANENT_HTTP_STATUSES = new Set([401, 403, 404]);

const CERTIFICATE_ERROR_CODES = new Set(['CERT_HAS_EXPIRED', 'CERT_UNTRUSTED', 'DEPTH_ZERO_SELF_SIGNED_CERT']);

const REDIRECT_HTTP_STATUSES = new Set([301, 302, 303, 307, 308]);

const HTTPS_PREFIX = 'https://';

/**
 * Returns the hex SHA-256 of a string or buffer.
 * @param {string | Buffer} data
 * @returns {string}
 */
function calculateSHA256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Throws unless the data's SHA-256 matches the expected checksum.
 * @param {string} data
 * @param {string} expectedChecksum
 * @param {string} url - For the error message
 */
function verifyChecksum(data, expectedChecksum, url) {
  const actualChecksum = calculateSHA256(data);
  if (actualChecksum !== expectedChecksum) {
    throw new Error(`Checksum verification failed for ${url}. Expected: ${expectedChecksum}, Got: ${actualChecksum}`);
  }
}

/** Raised when a feed answers with a redirect, or its response came from another URL; never retried. */
class RedirectRefusedError extends Error {
  /**
   * @param {string} url
   * @param {string} target - Location header or final response URL
   */
  constructor(url, target) {
    super(`Redirect refused: ${url} redirected to ${target || '(no location)'}. Feeds must answer directly.`);
    this.name = 'RedirectRefusedError';
  }
}

/**
 * Settles as the promise does, or rejects with an AbortError once the signal aborts.
 * @template Result
 * @param {Promise<Result>} promise
 * @param {AbortSignal} signal
 * @returns {Promise<Result>}
 */
function withAbort(promise, signal) {
  let removeListener = () => {};
  /** @type {Promise<never>} */
  const aborted = new Promise((unusedResolve, reject) => {
    const rejectWithAbort = () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      reject(abortError);
    };
    if (signal.aborted) {
      rejectWithAbort();
    } else {
      signal.addEventListener('abort', rejectWithAbort, { once: true });
      removeListener = () => signal.removeEventListener('abort', rejectWithAbort);
    }
  });

  return Promise.race([promise, aborted]).finally(removeListener);
}

/**
 * Reads a response body as UTF-8 text, rejecting once it exceeds maxBytes.
 * @param {Response} response
 * @param {number} maxBytes
 * @param {string} url - For the error message
 * @returns {Promise<string>}
 */
async function readBodyText(response, maxBytes, url) {
  const tooLarge = () => new Error(`Response from ${url} exceeds ${maxBytes} bytes`);

  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw tooLarge();
  }

  let text;
  if (typeof response.body?.getReader === 'function') {
    const reader = response.body.getReader();
    /** @type {Uint8Array[]} */
    const chunks = [];
    let receivedBytes = 0;
    let isDone = false;
    while (!isDone) {
      const { done, value } = await reader.read();
      isDone = done;
      if (value) {
        receivedBytes += value.byteLength;
        if (receivedBytes > maxBytes) {
          await reader.cancel();
          throw tooLarge();
        }
        chunks.push(value);
      }
    }
    text = Buffer.concat(chunks).toString('utf8');
  } else {
    text = await response.text();
    if (Buffer.byteLength(text ?? '', 'utf8') > maxBytes) {
      throw tooLarge();
    }
  }

  return text;
}

/**
 * Makes one request and processes its body, all within a single timeout.
 * @template Result
 * @param {string} url
 * @param {FetchOptions} options
 * @param {RequestInit} fetchInit
 * @param {(text: string) => Result | Promise<Result>} processText
 * @returns {Promise<Result>}
 */
async function fetchOnce(url, options, fetchInit, processText) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const response = await withAbort(
      fetch(url, { ...fetchInit, redirect: 'manual', signal: controller.signal }),
      controller.signal
    );

    // With redirect: 'manual', Node's fetch returns the 3xx response itself
    if (REDIRECT_HTTP_STATUSES.has(response.status)) {
      await response.body?.cancel?.();
      throw new RedirectRefusedError(url, response.headers?.get?.('location') ?? '');
    }

    // Guards against a fetch implementation that followed a redirect anyway
    if (typeof response.url === 'string' && response.url !== '' && response.url !== new URL(url).href) {
      await response.body?.cancel?.();
      throw new RedirectRefusedError(url, response.url);
    }

    if (PERMANENT_HTTP_STATUSES.has(response.status)) {
      await response.body?.cancel?.();
      throw new HttpError(response.status, url);
    }

    if (!response.ok) {
      await response.body?.cancel?.();
      throw new HttpError(response.status, url, response.statusText);
    }

    const text = await withAbort(readBodyText(response, options.maxResponseBytes, url), controller.signal);
    return await processText(text);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * True for a failure that a retry cannot fix.
 * @param {unknown} error
 * @returns {boolean}
 */
const isPermanentFailure = (error) =>
  (error instanceof HttpError && PERMANENT_HTTP_STATUSES.has(error.statusCode)) ||
  error instanceof RedirectRefusedError ||
  CERTIFICATE_ERROR_CODES.has(/** @type {string} */ (errorCode(error)));

/**
 * Enforces HTTPS, then fetches with retries and linear backoff; rethrows the last failure.
 * @template Result
 * @param {string} url
 * @param {FetchOptions} options
 * @param {RequestInit} fetchInit
 * @param {(text: string) => Result | Promise<Result>} processText
 * @returns {Promise<Result>}
 */
async function fetchWithRetry(url, options, fetchInit, processText) {
  if (!url.startsWith(HTTPS_PREFIX)) {
    throw new Error(`Insecure URL rejected: ${url}. Only HTTPS URLs are allowed.`);
  }

  /** @type {Result | undefined} */
  let result;
  /** @type {unknown} */
  let lastError = null;
  let isFinished = false;
  let isPermanent = false;

  for (let attempt = 0; attempt <= options.retries && !isFinished; attempt++) {
    try {
      result = await fetchOnce(url, options, fetchInit, processText);
      lastError = null;
      isFinished = true;
    } catch (error) {
      lastError = error;
      isPermanent = isPermanentFailure(error);

      if (CERTIFICATE_ERROR_CODES.has(/** @type {string} */ (errorCode(error)))) {
        lastError = new Error(`SSL certificate validation failed for ${url}: ${errorMessage(error)}`, { cause: error });
      } else if (error instanceof Error && error.name === 'AbortError') {
        lastError = new Error(`Request timeout for ${url} after ${options.timeoutMs}ms`, { cause: error });
      }

      if (!isPermanent && attempt < options.retries) {
        await sleep(options.retryDelayMs * (attempt + 1));
      }
      isFinished = isPermanent;
    }
  }

  if (isPermanent) {
    throw lastError;
  }

  if (lastError) {
    throw new Error(`Failed to fetch ${url} after ${options.retries + 1} attempts: ${errorMessage(lastError)}`, {
      cause: lastError,
    });
  }

  return /** @type {Result} */ (result);
}

/**
 * Fetches and parses JSON over HTTPS, verifying a checksum or structure when given.
 * @param {string} url - Must be HTTPS
 * @param {Partial<FetchOptions>} [overrides]
 * @returns {Promise<unknown>}
 */
async function fetchJSON(url, overrides = {}) {
  const options = { ...DEFAULT_FETCH_OPTIONS, ...overrides };

  return fetchWithRetry(url, options, { method: 'GET', headers: { Accept: 'application/json' } }, (text) => {
    if (!text) {
      throw new Error('Empty response body received');
    }

    let body;
    try {
      body = JSON.parse(text);
    } catch (parseError) {
      throw new Error(`Failed to parse JSON from ${url}: ${errorMessage(parseError)}`, { cause: parseError });
    }

    if (options.expectedChecksum) {
      verifyChecksum(text, options.expectedChecksum, url);
    }

    if (typeof options.verifyStructure === 'function' && !options.verifyStructure(body)) {
      throw new Error(`Structure verification failed for ${url}`);
    }

    return body;
  });
}

/**
 * Fetches a text body over HTTPS.
 * @param {string} url - Must be HTTPS
 * @param {Partial<FetchOptions>} [overrides]
 * @returns {Promise<string>}
 */
async function fetchText(url, overrides = {}) {
  const options = { ...DEFAULT_FETCH_OPTIONS, ...overrides };

  return fetchWithRetry(url, options, { method: 'GET', headers: { Accept: 'text/plain' } }, (text) => text);
}

export { fetchJSON, fetchText, calculateSHA256, verifyChecksum, DEFAULT_FETCH_OPTIONS, HttpError };
