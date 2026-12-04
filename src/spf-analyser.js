/**
 * Extracts IP addresses from DNS SPF records: inline ip4:/ip6: directives and nested include:
 * targets (docs/development.md#spf-resolution). Not DNSSEC-validated (docs/dns-security-guide.md).
 */

/** @import { IpSnapshot, Provider } from './types.js' */

import dns from 'node:dns/promises';
import { errorMessage } from './errors.js';
import * as logger from './utils/logger.js';
import { createEmptySnapshot, replaceProviderData } from './utils/provider-data.js';

// RFC 7208 §4.6.4: at most 10 DNS-querying mechanisms per evaluation
const MAX_SPF_DNS_LOOKUPS = 10;

const IP4_DIRECTIVE = 'ip4:';
const IP6_DIRECTIVE = 'ip6:';

/**
 * Joins one TXT answer's fragments (DNS splits records over 255 characters) into a record string.
 * @param {unknown} txtAnswer
 * @returns {string}
 */
const joinTxtFragments = (txtAnswer) => {
  let record = '';

  if (Array.isArray(txtAnswer)) {
    record = txtAnswer.join('');
  } else if (typeof txtAnswer === 'string') {
    record = txtAnswer;
  }

  return record;
};

/**
 * Reduces a resolveTxt() result to the SPF records it contains.
 * @param {string[][]} txtAnswers
 * @returns {string[]}
 */
const extractSpfRecords = (txtAnswers) => {
  /** @type {string[]} */
  const spfRecords = [];

  for (const txtAnswer of txtAnswers) {
    const record = joinTxtFragments(txtAnswer);
    if (record.startsWith('v=spf1 ') || record === 'v=spf1') {
      spfRecords.push(record);
    }
  }

  return spfRecords;
};

/**
 * Returns a name's single SPF record; throws when it has none or several (RFC 7208 §4.5).
 * @param {string[][]} txtAnswers
 * @param {string} name - For the error message
 * @returns {string}
 */
const selectSpfRecord = (txtAnswers, name) => {
  const spfRecords = extractSpfRecords(txtAnswers);
  if (spfRecords.length !== 1) {
    throw new Error(
      spfRecords.length === 0 ? `${name} has no SPF record` : `${name} has ${spfRecords.length} SPF records`
    );
  }
  return /** @type {string} */ (spfRecords[0]);
};

/**
 * Reads one SPF record, adding its inline IPs to `collected` and its include targets to `includeTargets`.
 * @param {string} spfRecord
 * @param {IpSnapshot} collected
 * @param {string[]} includeTargets
 */
const readSpfRecord = (spfRecord, collected, includeTargets) => {
  const fields = spfRecord.split(' ');

  for (const field of fields) {
    const components = field.split(':');

    if (field.startsWith('include:')) {
      // Only a bare "include:domain" is usable; anything with further colons is malformed.
      const includeTarget = components[1];
      if (components.length === 2 && includeTarget && !includeTargets.includes(includeTarget)) {
        includeTargets.push(includeTarget);
      }
    } else if (field.startsWith(IP4_DIRECTIVE)) {
      // Exactly one colon; anything else is malformed rather than truncated into an address
      const possibleAddress = components[1];
      if (components.length === 2 && possibleAddress) {
        if (possibleAddress.indexOf('/') > 0) {
          collected.ipv4.ranges.push(possibleAddress);
        } else {
          collected.ipv4.addresses.push(possibleAddress);
        }
      }
    } else if (field.startsWith(IP6_DIRECTIVE)) {
      // IPv6 contains colons, so take everything after the directive rather than splitting
      const possibleAddress = field.substring(IP6_DIRECTIVE.length);
      if (!possibleAddress) {
        // Empty directive; nothing to add.
      } else if (possibleAddress.indexOf('/') > 0) {
        collected.ipv6.ranges.push(possibleAddress);
      } else {
        collected.ipv6.addresses.push(possibleAddress);
      }
    }
  }
};

/**
 * Returns the number of addresses and ranges across both families.
 * @param {IpSnapshot} collected
 * @returns {number}
 */
const countCollected = (collected) =>
  collected.ipv4.addresses.length +
  collected.ipv4.ranges.length +
  collected.ipv6.addresses.length +
  collected.ipv6.ranges.length;

/**
 * Resolves a domain's SPF record and its includes, then installs the IPs found into the provider.
 * Throws, keeping the previous data, when the result is empty or incomplete.
 * @param {string} domain
 * @param {Provider} provider
 */
export const analyseSpf = async (domain, provider) => {
  try {
    const collected = createEmptySnapshot();
    /** @type {string[]} */
    const failedTargets = [];
    /** @type {string[]} */
    const includeTargets = [];

    // Step 1: read the root record; inline IPs count, and includes are queued
    readSpfRecord(selectSpfRecord(await dns.resolveTxt(domain), domain), collected, includeTargets);

    // Step 2: resolve the include chain a level at a time. readSpfRecord() appends to
    // includeTargets, so the next level is whatever this one added.
    const resolvedTargets = new Set();
    let pendingTargets = includeTargets.filter((target) => !resolvedTargets.has(target));

    while (pendingTargets.length > 0 && resolvedTargets.size < MAX_SPF_DNS_LOOKUPS) {
      const currentLevel = pendingTargets.slice(0, MAX_SPF_DNS_LOOKUPS - resolvedTargets.size);
      for (const target of currentLevel) {
        resolvedTargets.add(target);
      }

      const lookupResults = await Promise.allSettled(currentLevel.map((target) => dns.resolveTxt(target)));

      for (const [resultIndex, result] of lookupResults.entries()) {
        const target = currentLevel[resultIndex] ?? '';
        try {
          if (result.status === 'rejected') {
            throw result.reason;
          }
          readSpfRecord(selectSpfRecord(result.value, target), collected, includeTargets);
        } catch (error) {
          failedTargets.push(target);
          logger.error(`Failed to resolve SPF include ${target} for ${provider.name}: ${errorMessage(error)}`);
        }
      }

      pendingTargets = includeTargets.filter((target) => !resolvedTargets.has(target));
    }

    if (pendingTargets.length > 0) {
      logger.error(
        `Stopped resolving SPF includes for ${provider.name} at the ${MAX_SPF_DNS_LOOKUPS}-lookup limit; ` +
          `not followed: ${pendingTargets.join(', ')}`
      );
    }

    // Step 3: install only a complete, non-empty result; throwing keeps the previous data
    if (countCollected(collected) === 0) {
      throw new Error(`No SPF netblocks found for ${provider.name}; keeping previous data`);
    }

    const isComplete = failedTargets.length === 0 && pendingTargets.length === 0;
    if (isComplete) {
      replaceProviderData(provider, collected);
    } else {
      // A partial result is still better than nothing on a first load
      const hasExistingData = countCollected(provider) > 0;
      if (!hasExistingData) {
        replaceProviderData(provider, collected);
      }
      const unresolvedTargets = [...failedTargets, ...pendingTargets].join(', ');
      throw new Error(
        `Incomplete SPF data for ${provider.name} (unresolved: ${unresolvedTargets}); ` +
          (hasExistingData ? 'keeping previous data' : 'loaded partial data')
      );
    }
  } catch (error) {
    logger.error(`Failed to analyse SPF records for ${provider.name}: ${errorMessage(error)}`);
    throw error;
  }
};
