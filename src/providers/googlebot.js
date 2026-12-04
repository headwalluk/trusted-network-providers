import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';

// Google retired googlebot.json; its successor is common-crawlers.json.
const GOOGLE_ADDRESS_LIST_URL = 'https://developers.google.com/static/crawling/ipranges/common-crawlers.json';

/** @type {import('../types.js').Provider} */
export const googlebotProvider = {
  name: 'Googlebot',
  testAddresses: ['66.249.66.87', '66.249.70.93'],
  reload: async () => {
    await loadBundledPrefixes(
      googlebotProvider,
      path.join(import.meta.dirname, '../assets/googlebot-ips.json'),
      'googlebot'
    );
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(googlebotProvider, GOOGLE_ADDRESS_LIST_URL);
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
