/**
 * Jest config for `npm run test:live`: the provider test-address suites against the real
 * Stripe endpoints and DNS, without the network fakes the default suite installs.
 */

const LIVE_TEST_TIMEOUT_MS = 30_000;

export default {
  rootDir: '..',
  testEnvironment: 'node',
  transform: {},
  testMatch: ['<rootDir>/test/providers.test.js', '<rootDir>/test/ip-lookup-report.test.js'],
  testTimeout: LIVE_TEST_TIMEOUT_MS,
};
