/**
 * Loaders for providers whose data is a Google-style `{ prefixes: [...] }` feed, bundled or live.
 */

/** @import { Provider } from '../types.js' */

import { errorMessage } from '../errors.js';
import { fetchJSON } from './secure-http-client.js';
import { readVerifiedAsset } from './checksum-verifier.js';
import { replaceProviderData, snapshotFromPrefixes } from './provider-data.js';
import * as logger from './logger.js';

/**
 * Loads a provider's ranges from its checksum-verified bundled prefix feed.
 * @param {Provider} provider
 * @param {string} assetPath
 * @param {string} checksumKey - Key in checksums.json
 */
const loadBundledPrefixes = async (provider, assetPath, checksumKey) => {
  try {
    const assetData = JSON.parse(await readVerifiedAsset(assetPath, checksumKey));
    replaceProviderData(provider, snapshotFromPrefixes(assetData?.prefixes));
  } catch (error) {
    logger.error(`Failed to load ${provider.name} IPs: ${errorMessage(error)}`);
    throw error;
  }
};

/**
 * Loads a provider's ranges from its publisher's live prefix feed.
 * @param {Provider} provider
 * @param {string} url
 */
const fetchPrefixes = async (provider, url) => {
  try {
    const data = /** @type {{ prefixes?: unknown } | null} */ (await fetchJSON(url));
    if (!Array.isArray(data?.prefixes)) {
      throw new Error(`Invalid response format from ${provider.name} API`);
    }
    replaceProviderData(provider, snapshotFromPrefixes(data.prefixes));
  } catch (error) {
    logger.error(`Failed to reload ${provider.name} IPs from web: ${errorMessage(error)}`);
    throw error;
  }
};

export { fetchPrefixes, loadBundledPrefixes };
