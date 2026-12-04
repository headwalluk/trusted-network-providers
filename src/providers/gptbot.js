/** GPTBot: OpenAI's training crawler; shares prefixes with OAI-SearchBot (docs/providers.md#ai-crawlers). Source: https://openai.com/gptbot.json */

import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';
import { PROVIDER_CATEGORY_AI_CRAWLER } from '../categories.js';

const GPTBOT_ADDRESS_LIST_URL = 'https://openai.com/gptbot.json';

/** @type {import('../types.js').Provider} */
export const gptbotProvider = {
  name: 'GPTBot',
  category: PROVIDER_CATEGORY_AI_CRAWLER,
  testAddresses: ['132.196.86.1', '172.182.202.1'],
  reload: async () => {
    await loadBundledPrefixes(gptbotProvider, path.join(import.meta.dirname, '../assets/gptbot-ips.json'), 'gptbot');
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(gptbotProvider, GPTBOT_ADDRESS_LIST_URL);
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
