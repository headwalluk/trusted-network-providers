/** @type {import('../types.js').Provider} */
export const outlookProvider = {
  name: 'MS Outlook',
  ipv4: {
    addresses: [],
    ranges: ['40.92.0.0/15', '40.107.0.0/16', '52.100.0.0/14', '104.47.0.0/17'],
  },
  ipv6: {
    addresses: [],
    ranges: ['2a01:111:f400::/48', '2a01:111:f403::/48'],
  },
  testAddresses: ['40.107.92.136'],
};
