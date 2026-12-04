/** Applebot: Apple's crawler (Siri, Spotlight, Safari suggestions). Source: https://search.developer.apple.com/applebot.json */

import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';
import { PROVIDER_CATEGORY_AI_CRAWLER } from '../categories.js';

const APPLEBOT_ADDRESS_LIST_URL = 'https://search.developer.apple.com/applebot.json';

/** @type {import('../types.js').Provider} */
export const applebotProvider = {
  name: 'Applebot',
  category: PROVIDER_CATEGORY_AI_CRAWLER,
  testAddresses: ['17.241.208.161', '17.241.193.161'],
  reload: async () => {
    await loadBundledPrefixes(
      applebotProvider,
      path.join(import.meta.dirname, '../assets/applebot-ips.json'),
      'applebot'
    );
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(applebotProvider, APPLEBOT_ADDRESS_LIST_URL);
  },
  ipv4: {
    addresses: [],
    ranges: [],
  },
  ipv6: {
    addresses: [],
    ranges: [],
  },
};
