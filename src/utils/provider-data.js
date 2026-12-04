/**
 * Builds, validates and installs provider IP data. A reload builds a complete snapshot, then
 * installs it in one synchronous step (docs/development.md#reload-integrity).
 */

/** @import { IpFamily, IpPool, IpSnapshot, Provider } from '../types.js' */

import ipaddr from 'ipaddr.js';

/** @type {readonly IpFamily[]} */
const IP_FAMILIES = ['ipv4', 'ipv6'];

/** @type {readonly (keyof IpPool)[]} */
const POOL_LISTS = ['addresses', 'ranges'];

// Maximum combined addresses and ranges per provider
const MAX_ENTRIES_PER_PROVIDER = 10000;

// Problems listed individually in an error message before the rest are counted
const MAX_REPORTED_PROBLEMS = 10;

// ::ffff:0:0/96, the IPv4-mapped IPv6 block
const MAPPED_BLOCK_PREFIX_LENGTH = 96;

/** @type {Set<(provider: Provider) => void>} */
const dataReplacedListeners = new Set();

/**
 * Registers a callback that runs after any provider's data is replaced.
 * @param {(provider: Provider) => void} listener
 */
const onProviderDataReplaced = (listener) => {
  dataReplacedListeners.add(listener);
};

/**
 * Returns an empty snapshot: both families, no addresses, no ranges.
 * @returns {IpSnapshot}
 */
const createEmptySnapshot = () => ({
  ipv4: { addresses: [], ranges: [] },
  ipv6: { addresses: [], ranges: [] },
});

/**
 * Returns the family of an address string, or null if it does not parse.
 * @param {unknown} address
 * @returns {IpFamily | null}
 */
const addressFamily = (address) => {
  let family = null;
  if (typeof address === 'string' && ipaddr.isValid(address)) {
    family = ipaddr.parse(address).kind();
  }
  return family;
};

/**
 * Returns the family of a CIDR string, or null if it is not a valid CIDR.
 * @param {unknown} range
 * @returns {IpFamily | null}
 */
const rangeFamily = (range) => {
  let family = null;
  if (typeof range === 'string' && ipaddr.isValidCIDR(range)) {
    family = ipaddr.parseCIDR(range)[0].kind();
  }
  return family;
};

/**
 * True for an IPv4-mapped IPv6 address, or a CIDR of /96 or longer inside ::ffff:0:0/96.
 * Lookups convert mapped input to IPv4 first, so such an entry could never match.
 * @param {string} entry - A valid IPv6 address or CIDR
 * @param {keyof IpPool} listName
 * @returns {boolean}
 */
const isIpv4MappedEntry = (entry, listName) => {
  const [networkAddress, prefixLength] =
    listName === 'addresses' ? [ipaddr.parse(entry), MAPPED_BLOCK_PREFIX_LENGTH] : ipaddr.parseCIDR(entry);
  return (
    networkAddress.kind() === 'ipv6' &&
    /** @type {ipaddr.IPv6} */ (networkAddress).isIPv4MappedAddress() &&
    prefixLength >= MAPPED_BLOCK_PREFIX_LENGTH
  );
};

/**
 * Describes what is wrong with one pool entry, or returns null when it is valid.
 * @param {IpFamily} family - The pool the entry is listed in
 * @param {keyof IpPool} listName
 * @param {unknown} entry
 * @returns {string | null}
 */
const describeEntryProblem = (family, listName, entry) => {
  const entryFamily = listName === 'addresses' ? addressFamily(entry) : rangeFamily(entry);
  let problem = null;
  if (entryFamily === null) {
    problem = `${family}.${listName}: invalid entry ${JSON.stringify(entry)}`;
  } else if (entryFamily !== family) {
    problem = `${family}.${listName}: ${entry} is ${entryFamily}`;
  } else if (isIpv4MappedEntry(/** @type {string} */ (entry), listName)) {
    problem = `${family}.${listName}: ${entry} is IPv4-mapped and can never match; list it as IPv4`;
  }
  return problem;
};

/**
 * Lists every structural, syntax and family problem in a snapshot.
 * @param {unknown} snapshot
 * @returns {{ problems: string[], entryCount: number }}
 */
const findSnapshotProblems = (snapshot) => {
  /** @type {string[]} */
  const problems = [];
  /** @type {Partial<Record<IpFamily, unknown>>} */
  const families = typeof snapshot === 'object' && snapshot !== null ? snapshot : {};
  let entryCount = 0;

  for (const family of IP_FAMILIES) {
    const pool = /** @type {Partial<Record<keyof IpPool, unknown>> | undefined} */ (families[family]);
    if (!pool || typeof pool !== 'object') {
      problems.push(`${family}: missing`);
      continue;
    }

    for (const listName of POOL_LISTS) {
      const entries = pool[listName];
      if (!Array.isArray(entries)) {
        problems.push(`${family}.${listName}: not an array`);
        continue;
      }

      entryCount += entries.length;
      for (const entry of entries) {
        const problem = describeEntryProblem(family, listName, entry);
        if (problem !== null) {
          problems.push(problem);
        }
      }
    }
  }

  if (entryCount > MAX_ENTRIES_PER_PROVIDER) {
    problems.push(`${entryCount} entries exceeds the limit of ${MAX_ENTRIES_PER_PROVIDER}`);
  }

  return { problems, entryCount };
};

/**
 * Formats a problem list for an error message, truncating long lists.
 * @param {string[]} problems
 * @returns {string}
 */
const describeProblems = (problems) => {
  const shown = problems.slice(0, MAX_REPORTED_PROBLEMS).join('; ');
  const hiddenCount = problems.length - MAX_REPORTED_PROBLEMS;
  return hiddenCount > 0 ? `${shown}; and ${hiddenCount} more` : shown;
};

/**
 * Throws, listing every problem, unless the snapshot is valid (and non-empty when required).
 * @param {string} providerName
 * @param {unknown} snapshot
 * @param {{ requireData?: boolean }} [options]
 * @returns {asserts snapshot is IpSnapshot}
 */
const validateSnapshot = (providerName, snapshot, { requireData = true } = {}) => {
  const { problems, entryCount } = findSnapshotProblems(snapshot);

  if (requireData && problems.length === 0 && entryCount === 0) {
    problems.push('no addresses or ranges');
  }

  if (problems.length > 0) {
    throw new Error(`Invalid IP data for ${providerName}: ${describeProblems(problems)}`);
  }
};

/**
 * Validates a snapshot, then copies it into the provider's arrays in place and notifies listeners.
 * @param {Provider} provider
 * @param {unknown} snapshot
 * @param {{ requireData?: boolean }} [options]
 */
const replaceProviderData = (provider, snapshot, options = {}) => {
  validateSnapshot(provider.name, snapshot, options);

  for (const family of IP_FAMILIES) {
    if (!provider[family]) {
      provider[family] = { addresses: [], ranges: [] };
    }

    for (const listName of POOL_LISTS) {
      if (!Array.isArray(provider[family][listName])) {
        provider[family][listName] = [];
      }

      // In place, so callers holding a reference to the array see the new data
      const target = provider[family][listName];
      target.length = 0;
      for (const entry of snapshot[family][listName]) {
        target.push(entry);
      }
    }
  }

  for (const listener of dataReplacedListeners) {
    listener(provider);
  }
};

/**
 * Builds a snapshot from a Google-style `prefixes` array of { ipv4Prefix } / { ipv6Prefix } objects.
 * @param {unknown} prefixes
 * @returns {IpSnapshot}
 */
const snapshotFromPrefixes = (prefixes) => {
  if (!Array.isArray(prefixes)) {
    throw new Error('Expected a "prefixes" array');
  }

  const snapshot = createEmptySnapshot();
  /** @type {string[]} */
  const problems = [];

  for (const [entryIndex, entry] of /** @type {{ ipv4Prefix?: string, ipv6Prefix?: string }[]} */ (
    prefixes
  ).entries()) {
    const hasPrefix = entry?.ipv4Prefix !== undefined || entry?.ipv6Prefix !== undefined;
    if (!entry || typeof entry !== 'object' || !hasPrefix) {
      problems.push(`prefixes[${entryIndex}]: no ipv4Prefix or ipv6Prefix`);
      continue;
    }

    if (entry.ipv4Prefix !== undefined) {
      snapshot.ipv4.ranges.push(entry.ipv4Prefix);
    }

    if (entry.ipv6Prefix !== undefined) {
      snapshot.ipv6.ranges.push(entry.ipv6Prefix);
    }
  }

  if (problems.length > 0) {
    throw new Error(describeProblems(problems));
  }

  return snapshot;
};

/**
 * Builds a snapshot from a flat array of exact addresses of either family.
 * @param {unknown} addresses
 * @returns {IpSnapshot}
 */
const snapshotFromAddressList = (addresses) => {
  if (!Array.isArray(addresses)) {
    throw new Error('Expected an array of addresses');
  }

  const snapshot = createEmptySnapshot();
  /** @type {string[]} */
  const problems = [];

  for (const address of addresses) {
    const family = addressFamily(address);
    if (family === null || typeof address !== 'string') {
      problems.push(`invalid address ${JSON.stringify(address)}`);
    } else {
      snapshot[family].addresses.push(address);
    }
  }

  if (problems.length > 0) {
    throw new Error(describeProblems(problems));
  }

  return snapshot;
};

/**
 * Returns the non-blank, trimmed lines of a text asset.
 * @param {string} text
 * @returns {string[]}
 */
const nonBlankLines = (text) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

export {
  MAX_ENTRIES_PER_PROVIDER,
  addressFamily,
  createEmptySnapshot,
  describeEntryProblem,
  findSnapshotProblems,
  nonBlankLines,
  onProviderDataReplaced,
  rangeFamily,
  replaceProviderData,
  snapshotFromAddressList,
  snapshotFromPrefixes,
  validateSnapshot,
};
