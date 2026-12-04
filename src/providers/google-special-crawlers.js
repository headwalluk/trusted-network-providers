/** Google special-case crawlers: AdsBot, Mediapartners, APIs-Google, Google-Safety (docs/providers.md#google-crawler-feeds). */

import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';

const GOOGLE_ADDRESS_LIST_URL = 'https://developers.google.com/static/crawling/ipranges/special-crawlers.json';

/** @type {import('../types.js').Provider} */
export const googleSpecialCrawlersProvider = {
  name: 'Google Special Crawlers',
  testAddresses: ['66.249.90.77', '74.125.148.1'],
  reload: async () => {
    await loadBundledPrefixes(
      googleSpecialCrawlersProvider,
      path.join(import.meta.dirname, '../assets/google-special-crawlers.json'),
      'google-special-crawlers'
    );
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(googleSpecialCrawlersProvider, GOOGLE_ADDRESS_LIST_URL);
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
