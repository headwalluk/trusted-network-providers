/** Google Workspace mail servers, from SPF; not DNSSEC-validated (docs/dns-security-guide.md). Source: https://support.google.com/a/answer/60764 */

import { analyseSpf } from '../spf-analyser.js';

/** @type {import('../types.js').Provider} */
export const googleWorkspaceProvider = {
  name: 'Google Workspace',
  testAddresses: ['74.125.0.1'],
  ipv4: {
    addresses: [],
    ranges: [],
  },
  ipv6: {
    addresses: [],
    ranges: [],
  },
  reload: async () => {
    return await analyseSpf('_spf.google.com', googleWorkspaceProvider);
  },
};
