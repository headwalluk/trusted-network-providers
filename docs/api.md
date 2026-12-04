# API reference

For developers calling the library. Getting set up: [getting-started.md](getting-started.md).

```javascript
import {
  trustedProviders,
  PROVIDER_STATE_READY,
  PROVIDER_STATE_LOADING,
  PROVIDER_STATE_ERROR,
  PROVIDER_STATE_STALE,
  PROVIDER_CATEGORIES,
  PROVIDER_CATEGORY_AI_CRAWLER,
} from '@headwall/trusted-network-providers';
```

`trustedProviders` is a singleton. The default export is the same object and remains supported.
Type declarations ship with the package (`types/index.d.ts`), including `Provider`,
`ProviderInput`, `ProviderStatus` and `ProviderEvents`.

## Lookups

### `getTrustedProvider(ipAddress)`

Returns the name of the first registered provider whose addresses or ranges contain the address,
or `null`. Accepts IPv4 and IPv6 in any valid spelling; an IPv4-mapped IPv6 address
(`::ffff:192.0.2.1`) is matched as IPv4. Anything that is not a valid address string returns
`null` and logs an error. Input over 64 characters is refused unparsed and is not cached, so
untrusted input cannot fill the cache with long keys.

Providers are tested in registration order and the first match wins, so where ranges overlap
the earlier provider is reported. Results, misses included, are cached (see
[Caching](#caching)).

### `isTrusted(ipAddress)`

`true` when `getTrustedProvider()` returns a provider name.

## Providers

### `loadDefaultProviders({ excludeCategories })`

Registers every built-in provider not already registered. `excludeCategories` (optional, an
array) leaves providers in those categories unregistered. Built-in providers are listed in
[providers.md](providers.md).

### `reloadAll()`

Reloads every provider that has a `reload()` and resolves to one `PromiseSettledResult` per such
provider, in registration order. It never rejects; inspect the results or listen for
`reload:error`.

#### Reload behaviour

- A provider fails as a whole if its reload throws (even synchronously), or if any promise in an
  array it returns rejects
- A failed or incomplete reload sets the state to `'error'` and leaves `lastUpdated` alone, so a
  provider that keeps failing goes stale. Built-in providers also keep their previous data; a
  custom provider keeps it only if its `reload()` follows the pattern below
- A `reloadAll()` that starts while a provider is still reloading joins that reload instead of
  starting another, so an older fetch can never finish after, and overwrite, a newer one. Calling a
  provider's own `reload()` or `reloadFromWeb()` directly bypasses this
- SPF providers fail when a record yields nothing, an include cannot be resolved, a name has no
  SPF record or more than one, or the 10-lookup limit is reached. A first load with some includes unresolved installs what it found
  and still reports the failure
- Bundled assets whose checksum does not match `src/assets/checksums.json` are refused

#### Custom providers that reload

The registry calls a custom provider's `reload()` but cannot undo what it changes, so a `reload()`
that updates its arrays and then throws leaves the lookups on half-changed data. Do all the work
that can fail first, then replace the arrays' contents in one synchronous step at the end.
Lookups are synchronous, so none sees a mixture:

```javascript
const officeProvider = {
  name: 'My Office',
  ipv4: { addresses: [], ranges: [] },
  ipv6: { addresses: [], ranges: [] },
  reload: async () => {
    const { ipv4Ranges, ipv6Ranges } = await fetchOfficeRanges(); // may throw: nothing changed yet
    officeProvider.ipv4.ranges.splice(0, Infinity, ...ipv4Ranges);
    officeProvider.ipv6.ranges.splice(0, Infinity, ...ipv6Ranges);
  },
};
trustedProviders.addProvider(officeProvider);
```

Unlike a built-in provider's data, a custom provider's new entries are not validated on reload;
check them before the final step.

### `addProvider(provider)`

Registers a provider. A provider whose name is already registered is ignored. Throws when:

- 100 providers are already registered
- the provider holds more than 10,000 addresses and ranges combined
- a list is not an array, a range is not valid CIDR, or an entry is in the wrong family's pool
- an IPv6 pool lists an IPv4-mapped address (`::ffff:192.0.2.1`) or range inside `::ffff:0:0/96`.
  Lookups match mapped input as IPv4, so list these in the IPv4 pool
- `category` is set but is not a non-empty string

```javascript
trustedProviders.addProvider({
  name: 'My CDN', // required, unique
  category: 'cdn', // optional
  testAddresses: ['192.0.2.1'], // optional, used by runTests()
  reload: async () => {}, // optional
  ipv4: { addresses: ['192.0.2.1'], ranges: ['198.51.100.0/24'] },
  ipv6: { addresses: [], ranges: ['2001:db8::/32'] },
});
```

Absent `ipv4` / `ipv6` pools and lists become empty arrays.

### `deleteProvider(name)`, `hasProvider(name)`, `getAllProviders()`

Remove a provider by name; test whether one is registered; return a copy of the registry array.
Removing a provider clears the lookup caches.

### `getProviderStatus(name)`

Returns `{ state, lastUpdated, lastError }`, or `null` for an unknown provider.

- `state`: `'ready'`, `'loading'`, `'error'` or `'stale'` (the `PROVIDER_STATE_*` constants)
- `lastUpdated`: epoch milliseconds of the last successful reload, or `null`
- `lastError`: what the last failed reload threw, or `null`

### `runTests()`

Looks up every provider's `testAddresses`, plus two addresses that should match nothing, and logs
✅ or ❌ for each at level `info`.

## Provider categories

A category groups providers a consumer may want to act on as a set. The one category defined
today is `ai-crawler` (`PROVIDER_CATEGORY_AI_CRAWLER`): **Applebot**, **GPTBot**,
**OAI-SearchBot** and **ChatGPT-User**. Membership is decided by who operates the crawler, not
how it behaves.

Trusted status is a strong privilege (consumers use it to bypass rate limits and blocklists),
and whether an AI crawler has earned it is each consumer's judgement. Filtering by category
rather than by name means a crawler added to the category in a later release is picked up
automatically, where a hand-maintained list of names would silently keep trusting it.

```javascript
// Preferred: never register them, so no lookup can resolve against one in between
trustedProviders.loadDefaultProviders({ excludeCategories: [PROVIDER_CATEGORY_AI_CRAWLER] });

// Or withdraw them later; returns the names removed, in registration order
const removed = trustedProviders.deleteProvidersByCategory(PROVIDER_CATEGORY_AI_CRAWLER);

// Inspect membership without changing anything
trustedProviders.getProvidersByCategory(PROVIDER_CATEGORY_AI_CRAWLER);
```

Excluding a category does not mark those networks as bad. It withdraws the privilege, so they are
judged on their own behaviour. Providers you register may carry a category of your own; an
uncategorised provider never matches a category filter. `PROVIDER_CATEGORIES` lists the
categories the built-in providers use.

## Lifecycle events

`on(event, listener)`, `once(event, listener)` and `off(event, listener)` wrap a Node
`EventEmitter` and return it.

| Event            | Payload                                                                         |
| ---------------- | ------------------------------------------------------------------------------- |
| `reload:start`   | `{ provider }`                                                                  |
| `reload:success` | `{ provider, timestamp }`                                                       |
| `reload:error`   | `{ provider, error, timestamp }`                                                |
| `stale`          | `{ provider, lastUpdated, staleDuration, timestamp }`                           |
| `error`          | Deprecated alias of `reload:error`, emitted only while something listens for it |

### Staleness

`checkStaleness()` marks every provider whose last successful reload is older than the threshold
as `'stale'`, emits `stale` for each, and returns their names. It does not run on its own; call it
on a timer. `setStalenessThreshold(ms)` / `getStalenessThreshold()` set and read the threshold
(default 24 hours). Non-positive or non-finite values are ignored.

## Caching

Lookup results are cached for one hour by default, up to 10,000 addresses, and cleared whenever
provider data changes (`addProvider`, `deleteProvider`, any reload).
`setResultCacheTTL(ms)` / `getResultCacheTTL()` set and read the TTL; setting it empties the
cache. Values that are not positive integers are ignored.

## Logging

`setLogLevel(level)` / `getLogLevel()`. Levels, quietest first: `'silent'`, `'error'` (default),
`'warn'`, `'info'`, `'debug'`. `error` and `warn` go to stderr, `info` and `debug` to stdout.
`'silent'` mutes errors too, so the host application decides what reaches its output. An unknown
level throws.
