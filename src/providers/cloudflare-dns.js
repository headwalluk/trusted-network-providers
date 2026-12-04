/** Cloudflare public DNS resolvers; registered before the Cloudflare CDN provider, whose 2606:4700::/32 contains them. */

/** @type {import('../types.js').Provider} */
export const cloudflareDnsProvider = {
  name: 'Cloudflare DNS',
  testAddresses: ['1.1.1.1', '1.0.0.1', '1.1.1.3', '2606:4700:4700::1111', '2606:4700:4700::1001'],
  ipv4: {
    addresses: [],
    ranges: ['1.1.1.0/24', '1.0.0.0/24'],
  },
  ipv6: {
    addresses: [],
    ranges: ['2606:4700:4700::/48'],
  },
};
