/**
 * Preload for CLI tests (`node --import`): every fetch and dns.resolveTxt fails, as with no network.
 */

import dns from 'node:dns/promises';

globalThis.fetch = async (input) => {
  throw new TypeError(`fetch failed: network is down in this test (${String(input)})`);
};

dns.resolveTxt = async (hostname) => {
  throw Object.assign(new Error(`queryTxt ECONNREFUSED ${hostname} (network is down in this test)`), {
    code: 'ECONNREFUSED',
  });
};
