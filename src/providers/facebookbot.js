import path from 'node:path';
import { readVerifiedAsset } from '../utils/checksum-verifier.js';
import { createEmptySnapshot, nonBlankLines, replaceProviderData } from '../utils/provider-data.js';
import * as logger from '../utils/logger.js';
import { errorMessage } from '../errors.js';

/** @type {import('../types.js').Provider} */
export const facebookbotProvider = {
  name: 'FacebookBot',
  testAddresses: ['57.141.0.3'],
  reload: async () => {
    try {
      const snapshot = createEmptySnapshot();
      snapshot.ipv4.ranges = nonBlankLines(
        await readVerifiedAsset(path.resolve(import.meta.dirname, '../assets/facebookbot-ip4s.txt'), 'facebookbot-ipv4')
      );
      snapshot.ipv6.ranges = nonBlankLines(
        await readVerifiedAsset(path.resolve(import.meta.dirname, '../assets/facebookbot-ip6s.txt'), 'facebookbot-ipv6')
      );

      replaceProviderData(facebookbotProvider, snapshot);
    } catch (error) {
      logger.error(`Failed to load FacebookBot IPs: ${errorMessage(error)}`);
      throw error;
    }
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
