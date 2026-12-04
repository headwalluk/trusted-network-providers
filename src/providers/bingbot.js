/** Bingbot: Microsoft's Bing search crawler. Source: https://www.bing.com/toolbox/bingbot.json */

import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';

const BING_ADDRESS_LIST_URL = 'https://www.bing.com/toolbox/bingbot.json';

/** @type {import('../types.js').Provider} */
export const bingbotProvider = {
  name: 'Bingbot',
  testAddresses: ['157.55.39.1', '207.46.13.1'],
  reload: async () => {
    await loadBundledPrefixes(bingbotProvider, path.join(import.meta.dirname, '../assets/bingbot-ips.json'), 'bingbot');
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(bingbotProvider, BING_ADDRESS_LIST_URL);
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
