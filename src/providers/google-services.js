/** @type {import('../types.js').Provider} */
export const googleServicesProvider = {
  name: 'Google Services',
  ipv4: {
    addresses: ['8.8.8.8', '8.8.4.4'],
    ranges: [],
  },
  ipv6: {
    addresses: ['2001:4860:4860::8888', '2001:4860:4860::8844'],
    ranges: [],
  },
  testAddresses: ['8.8.8.8', '8.8.4.4', '2001:4860:4860::8888', '2001:4860:4860::8844'],
};
