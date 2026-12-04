/**
 * Error classes and helpers shared across the library.
 */

/** Raised for a non-2xx HTTP response. */
export class HttpError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} url
   * @param {string} [statusText]
   */
  constructor(statusCode, url, statusText = '') {
    super(`HTTP ${statusCode} error for ${url}${statusText ? `: ${statusText}` : ''}`);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.url = url;
  }
}

/**
 * Returns a caught value's message: an Error's message, or the value as a string.
 * @param {unknown} error
 * @returns {string}
 */
export const errorMessage = (error) => (error instanceof Error ? error.message : String(error));

/**
 * Returns a caught value's `code` (or its cause's, as native fetch wraps transport errors), if any.
 * @param {unknown} error
 * @returns {unknown}
 */
export const errorCode = (error) => {
  /** @type {{ code?: unknown, cause?: { code?: unknown } }} */
  const candidate = typeof error === 'object' && error !== null ? error : {};
  return candidate.code ?? candidate.cause?.code;
};
