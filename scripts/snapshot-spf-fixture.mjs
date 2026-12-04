#!/usr/bin/env node
/**
 * snapshot-spf-fixture.mjs: records the live TXT answers for the SPF providers' domains and every
 * include they reach, as the fixture test/helpers/network-fakes.js serves (test/fixtures/README.md).
 *
 * Usage: node scripts/snapshot-spf-fixture.mjs > test/fixtures/spf-records.json
 */

import dns from 'node:dns/promises';

const ROOT_DOMAINS = ['_spf.google.com', 'mailgun.org'];
const INCLUDE_PREFIX = 'include:';
const SPF_VERSION_PREFIX = 'v=spf1';

/** Returns only the SPF answers from a resolveTxt() result, fragments kept as DNS returned them. */
const spfAnswers = (txtAnswers) => txtAnswers.filter((fragments) => fragments.join('').startsWith(SPF_VERSION_PREFIX));

/** Returns the include targets named in a domain's SPF answers. */
const includeTargets = (txtAnswers) =>
  txtAnswers
    .map((fragments) => fragments.join(''))
    .flatMap((record) => record.split(' '))
    .filter((field) => field.startsWith(INCLUDE_PREFIX))
    .map((field) => field.slice(INCLUDE_PREFIX.length));

const records = {};
const pending = [...ROOT_DOMAINS];
while (pending.length > 0) {
  const domain = pending.shift();
  if (domain === undefined || Object.hasOwn(records, domain)) {
    continue;
  }
  const txtAnswers = spfAnswers(await dns.resolveTxt(domain));
  records[domain] = txtAnswers;
  pending.push(...includeTargets(txtAnswers));
}

const sortedRecords = Object.fromEntries(
  Object.entries(records).sort(([first], [second]) => first.localeCompare(second))
);
process.stdout.write(`${JSON.stringify(sortedRecords, null, 2)}\n`);
