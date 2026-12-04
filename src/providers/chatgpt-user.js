/** ChatGPT-User: OpenAI's user-triggered fetcher (docs/providers.md#ai-crawlers). Source: https://openai.com/chatgpt-user.json */

import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';
import { PROVIDER_CATEGORY_AI_CRAWLER } from '../categories.js';

const CHATGPT_USER_ADDRESS_LIST_URL = 'https://openai.com/chatgpt-user.json';

/** @type {import('../types.js').Provider} */
export const chatgptUserProvider = {
  name: 'ChatGPT-User',
  category: PROVIDER_CATEGORY_AI_CRAWLER,
  testAddresses: ['104.208.184.193', '104.210.139.193'],
  reload: async () => {
    await loadBundledPrefixes(
      chatgptUserProvider,
      path.join(import.meta.dirname, '../assets/chatgpt-user-ips.json'),
      'chatgpt-user'
    );
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(chatgptUserProvider, CHATGPT_USER_ADDRESS_LIST_URL);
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
