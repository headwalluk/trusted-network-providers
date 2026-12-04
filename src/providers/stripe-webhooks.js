/** Stripe Webhooks source addresses, fetched at reload. */

import { loadStripeAddresses } from '../utils/stripe-feed.js';

const STRIPE_ADDRESSES_URL = 'https://stripe.com/files/ips/ips_webhooks.json';

/** @type {import('../types.js').Provider} */
export const stripeWebhooksProvider = {
  name: 'Stripe Webhooks',
  reload: async () => {
    await loadStripeAddresses(stripeWebhooksProvider, STRIPE_ADDRESSES_URL, 'WEBHOOKS');
  },
  testAddresses: ['35.154.171.200'],
  ipv4: {
    addresses: [],
    ranges: [],
  },
  ipv6: {
    addresses: [],
    ranges: [],
  },
};
