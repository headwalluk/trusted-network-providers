/** Google user-triggered fetchers: Gmail image proxy, Chrome prefetch proxy, Feedfetcher (docs/providers.md#google-crawler-feeds). */

import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';

const GOOGLE_ADDRESS_LIST_URL =
  'https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers-google.json';

/** @type {import('../types.js').Provider} */
export const googleUserFetchersProvider = {
  name: 'Google User-Triggered Fetchers',
  testAddresses: ['66.249.93.169', '66.249.81.5'],
  reload: async () => {
    await loadBundledPrefixes(
      googleUserFetchersProvider,
      path.join(import.meta.dirname, '../assets/google-user-fetchers.json'),
      'google-user-fetchers'
    );
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(googleUserFetchersProvider, GOOGLE_ADDRESS_LIST_URL);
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
