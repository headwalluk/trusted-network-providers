/** @type {import('../types.js').Provider} */
export const fakeProvider = {
  name: 'Fake Provider',
  testAddresses: ['1.2.3.4'],
  ipv4: {
    addresses: ['1.2.3.4', '11.22.33.44'],
    ranges: [],
  },
  ipv6: {
    addresses: [],
    ranges: [],
  },
};
