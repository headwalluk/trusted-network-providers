/**
 * SHA-256 verification of bundled assets against src/assets/checksums.json.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateSHA256 } from './secure-http-client.js';

/** @typedef {{ providers: Record<string, { sha256?: string } | undefined> }} ChecksumManifest */

const CHECKSUMS_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/checksums.json');

/** @type {ChecksumManifest | null} */
let cachedChecksums = null;

/**
 * Returns the checksum manifest, reading it once; throws if it is unreadable.
 * @returns {Promise<ChecksumManifest>}
 */
async function loadChecksums() {
  if (cachedChecksums === null) {
    const manifest = JSON.parse(await readFile(CHECKSUMS_PATH, 'utf8'));
    cachedChecksums = { providers: manifest?.providers ?? {} };
  }
  return cachedChecksums;
}

/**
 * Returns the expected checksum for a manifest key, or null if it has none.
 * @param {string} providerKey - Key in checksums.json, e.g. 'googlebot'
 * @returns {Promise<string | null>}
 */
async function getExpectedChecksum(providerKey) {
  const checksums = await loadChecksums();
  return checksums.providers[providerKey]?.sha256 ?? null;
}

/**
 * Reads a bundled asset, returning its contents only if they match the manifest.
 * @param {string} filePath - Path to the asset
 * @param {string} providerKey - Key in checksums.json
 * @returns {Promise<string>}
 */
async function readVerifiedAsset(filePath, providerKey) {
  const expectedChecksum = await getExpectedChecksum(providerKey);
  if (!expectedChecksum) {
    throw new Error(`No checksum configured for ${providerKey}; refusing to load ${filePath}`);
  }

  // One read serves both the hash and the caller, so the bytes checked are the bytes used
  const fileContent = await readFile(filePath, 'utf8');
  const actualChecksum = calculateSHA256(fileContent);
  if (actualChecksum !== expectedChecksum) {
    throw new Error(
      `Checksum mismatch for ${providerKey} at ${filePath} ` +
        `(expected ${expectedChecksum}, got ${actualChecksum}); refusing to load it`
    );
  }

  return fileContent;
}

export { loadChecksums, getExpectedChecksum, readVerifiedAsset };
