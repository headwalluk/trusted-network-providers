/**
 * Loader for Stripe's published IP lists: `{ <KEY>: ['192.0.2.1', ...] }`.
 */

/** @import { Provider } from '../types.js' */

import { errorMessage } from '../errors.js';
import { fetchJSON } from './secure-http-client.js';
import { replaceProviderData, snapshotFromAddressList } from './provider-data.js';
import * as logger from './logger.js';

const IPV4_ADDRESS_PATTERN = /^\d+\.\d+\.\d+\.\d+$/;

/**
 * Fetches a Stripe IP list and installs the IPv4 addresses held under listKey.
 * @param {Provider} provider
 * @param {string} url
 * @param {string} listKey - The response property holding the list, e.g. 'API'
 */
export const loadStripeAddresses = async (provider, url, listKey) => {
  /** @param {unknown} body */
  const verifyStructure = (body) => {
    const list = /** @type {Record<string, unknown> | null} */ (body)?.[listKey];
    return (
      Array.isArray(list) &&
      list.length > 0 &&
      list.every((address) => typeof address === 'string' && IPV4_ADDRESS_PATTERN.test(address))
    );
  };

  try {
    const body = /** @type {Record<string, unknown>} */ (await fetchJSON(url, { verifyStructure }));
    replaceProviderData(provider, snapshotFromAddressList(body[listKey]));
  } catch (error) {
    logger.error(`Failed to reload ${provider.name} IPs: ${errorMessage(error)}`);
    throw error;
  }
};
