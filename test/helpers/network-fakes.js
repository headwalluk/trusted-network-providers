/**
 * Jest setup file: replaces fetch and dns.resolveTxt with fakes that answer from test/fixtures/,
 * so no suite reaches a third party. Unknown URLs and hosts fail the way a dead network does.
 * Suites that install their own fetch mock save and restore whatever is set here.
 * The live equivalent is `npm run test:live` (docs/development.md#tests).
 */

import dns from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const FIXTURES_DIR = path.join(import.meta.dirname, '../fixtures');

/**
 * Reads a fixture file as text.
 * @param {string} fileName
 * @returns {string}
 */
const readFixture = (fileName) => readFileSync(path.join(FIXTURES_DIR, fileName), 'utf8');

/** URL → fixture file served for it. */
const FETCH_FIXTURES = new Map([
  ['https://stripe.com/files/ips/ips_api.json', 'stripe-api-response.json'],
  ['https://stripe.com/files/ips/ips_webhooks.json', 'stripe-webhooks-response.json'],
]);

/** Domain → TXT answers, as dns.resolveTxt returns them. @type {Record<string, string[][]>} */
const SPF_RECORDS = JSON.parse(readFixture('spf-records.json'));

/**
 * Serves a fixture for a known URL; rejects any other as a network failure.
 * @param {string | URL | Request} input
 * @returns {Promise<Response>}
 */
const fakeFetch = async (input) => {
  const url = input instanceof Request ? input.url : String(input);
  const fixtureName = FETCH_FIXTURES.get(url);
  if (fixtureName === undefined) {
    throw new TypeError(`fetch failed: network access is disabled in tests (${url})`);
  }
  return new Response(readFixture(fixtureName), { status: 200, headers: { 'content-type': 'application/json' } });
};

/**
 * Answers from the SPF fixture; any other host fails with ENOTFOUND.
 * @param {string} hostname
 * @returns {Promise<string[][]>}
 */
const fakeResolveTxt = async (hostname) => {
  const answers = SPF_RECORDS[hostname];
  if (answers === undefined) {
    throw Object.assign(new Error(`queryTxt ENOTFOUND ${hostname} (network access is disabled in tests)`), {
      code: 'ENOTFOUND',
      hostname,
    });
  }
  return structuredClone(answers);
};

globalThis.fetch = fakeFetch;
dns.resolveTxt = fakeResolveTxt;
