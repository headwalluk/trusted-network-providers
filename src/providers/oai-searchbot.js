/** OAI-SearchBot: OpenAI's search crawler; shares prefixes with GPTBot (docs/providers.md#ai-crawlers). Source: https://openai.com/searchbot.json */

import path from 'node:path';
import { fetchPrefixes, loadBundledPrefixes } from '../utils/prefix-feed.js';
import { PROVIDER_CATEGORY_AI_CRAWLER } from '../categories.js';

const OAI_SEARCHBOT_ADDRESS_LIST_URL = 'https://openai.com/searchbot.json';

/** @type {import('../types.js').Provider} */
export const oaiSearchbotProvider = {
  name: 'OAI-SearchBot',
  category: PROVIDER_CATEGORY_AI_CRAWLER,
  testAddresses: ['135.234.64.1', '104.210.140.129'],
  reload: async () => {
    await loadBundledPrefixes(
      oaiSearchbotProvider,
      path.join(import.meta.dirname, '../assets/oai-searchbot-ips.json'),
      'oai-searchbot'
    );
  },
  reloadFromWeb: async () => {
    await fetchPrefixes(oaiSearchbotProvider, OAI_SEARCHBOT_ADDRESS_LIST_URL);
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
