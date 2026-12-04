/**
 * Shared JSDoc types. This module exports no values; import types with `@import`.
 */

/** @typedef {'ipv4' | 'ipv6'} IpFamily */

/**
 * Exact addresses and CIDR ranges for one address family.
 * @typedef {object} IpPool
 * @property {string[]} addresses - Individual addresses, e.g. '192.0.2.1'
 * @property {string[]} ranges - CIDR ranges, e.g. '192.0.2.0/24'
 */

/**
 * A provider's complete IP data, for both families.
 * @typedef {object} IpSnapshot
 * @property {IpPool} ipv4
 * @property {IpPool} ipv6
 */

/**
 * A registered provider. Lookups test its pools in registration order.
 * @typedef {object} Provider
 * @property {string} name - Display name, returned by getTrustedProvider()
 * @property {string} [category] - Group the provider belongs to, e.g. 'ai-crawler'
 * @property {string[]} [testAddresses] - Sample addresses that should resolve to this provider
 * @property {() => unknown} [reload] - Refreshes the provider's data; may return a promise or an array of promises
 * @property {() => Promise<void>} [reloadFromWeb] - Refreshes from the publisher's live feed instead of the bundled asset
 * @property {IpPool} ipv4
 * @property {IpPool} ipv6
 */

/**
 * A provider as passed to addProvider(): absent pools and lists default to empty.
 * @typedef {object} ProviderInput
 * @property {string} name
 * @property {string} [category]
 * @property {string[]} [testAddresses]
 * @property {() => unknown} [reload]
 * @property {() => Promise<void>} [reloadFromWeb]
 * @property {Partial<IpPool>} [ipv4]
 * @property {Partial<IpPool>} [ipv6]
 */

/** @typedef {'ready' | 'loading' | 'error' | 'stale'} ProviderState */

/**
 * @typedef {object} ProviderStatus
 * @property {ProviderState} state
 * @property {number | null} lastUpdated - Epoch milliseconds of the last successful reload
 * @property {unknown} lastError - What the last failed reload threw, or null
 */

export {};
