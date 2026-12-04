/** Stripe API source addresses, fetched at reload. */

import { loadStripeAddresses } from '../utils/stripe-feed.js';

const STRIPE_ADDRESSES_URL = 'https://stripe.com/files/ips/ips_api.json';

/** @type {import('../types.js').Provider} */
export const stripeApiProvider = {
  name: 'Stripe API',
  reload: async () => {
    await loadStripeAddresses(stripeApiProvider, STRIPE_ADDRESSES_URL, 'API');
  },
  testAddresses: ['34.237.253.141'],
  ipv4: {
    addresses: [],
    ranges: [],
  },
  ipv6: {
    addresses: [],
    ranges: [],
  },
};
