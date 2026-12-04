/** Mailgun mail servers, from SPF; not DNSSEC-validated (docs/dns-security-guide.md). */

import { analyseSpf } from '../spf-analyser.js';

/** @type {import('../types.js').Provider} */
export const mailgunProvider = {
  name: 'Mailgun',

  // One address from _spf.eu.mailgun.org, one from _spf1.mailgun.org two include levels down
  testAddresses: ['161.38.204.1', '69.72.36.213'],

  ipv4: {
    addresses: [],
    ranges: [],
  },

  ipv6: {
    addresses: [],
    ranges: [],
  },

  reload: async () => {
    return await analyseSpf('mailgun.org', mailgunProvider);
  },
};
