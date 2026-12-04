# Development

For developers working on the library itself. Using it: [api.md](api.md).

## Setup and the check script

```bash
npm install
npm run check    # typecheck, lint, format check, Jest suite, lint-rule tests
```

`npm run check` must pass before a change is called done. Other scripts:

| Script                            | What it does                                                      |
| --------------------------------- | ----------------------------------------------------------------- |
| `npm run typecheck`               | `tsc` over `src/` and `bin/` with `checkJs` (no output)           |
| `npm run lint` / `lint:fix`       | ESLint, including the house rules in `tools/eslint-plugin-house/` |
| `npm run format` / `format:check` | Prettier                                                          |
| `npm test`                        | Jest (`test/`), then the lint-rule tests under `node --test`      |
| `npm run test:jest -- <file>`     | One Jest file                                                     |
| `npm run build:types`             | Emit `.d.ts` files to `types/` (run by `prepublishOnly`)          |
| `npm run lookup -- <ip>`          | The CLI, from source                                              |

## Design choices

- **JavaScript, typechecked.** The source is plain ES-module JavaScript with JSDoc types,
  checked by `tsc` under `strict` and `noUncheckedIndexedAccess`. There is no build step for the
  code: `src/` is what ships. Declarations are generated into `types/` at publish time
- **Jest** is the test runner. It needs `--experimental-vm-modules` for ESM
- **No configuration module.** A library takes its settings through its API
  (`setLogLevel`, `setResultCacheTTL`, ...), never from the environment; lint forbids
  `process.env`
- **One runtime dependency**, `ipaddr.js`, for address parsing and CIDR matching. HTTP is native
  `fetch`, hashing is `node:crypto`, DNS is `node:dns`

## Layout

```
src/index.js               registry, lookup, events, caches (the public API)
src/types.js               shared JSDoc typedefs
src/categories.js          provider category constants
src/errors.js              HttpError, errorMessage(), errorCode()
src/spf-analyser.js        SPF record resolution
src/lru-cache.js           parsed-range cache
src/ttl-cache.js           lookup-result cache
src/utils/provider-data.js snapshot validation and installation
src/utils/prefix-feed.js   loaders for Google-style { prefixes } feeds
src/utils/stripe-feed.js   loader for Stripe's IP lists
src/utils/secure-http-client.js  HTTPS-only fetch
src/utils/checksum-verifier.js   bundled-asset checksum checks
src/utils/logger.js        level-gated console output
src/providers/*.js         one provider per file, each a named export
src/assets/                bundled feeds and checksums.json
bin/lookup.js              the trusted-lookup CLI
scripts/                   update-assets.sh, validate-asset.mjs, build.sh
tools/eslint-plugin-house/ house lint rules and their tests
```

## How a lookup works

1. The input is parsed with `ipaddr.js`. IPv4-mapped IPv6 is converted to IPv4, and the
   canonical string becomes the cache key, so equivalent spellings share a cache entry
2. A result-cache hit returns at once. Misses are cached too, as `null`
3. Otherwise providers are scanned in registration order. Each provider's exact addresses are
   compared in canonical form, then its CIDR ranges are matched; parsed ranges are kept in an
   LRU cache. The first match wins
4. Any change to provider data (`addProvider`, `deleteProvider`, a reload, or a direct
   `reload()` call through `replaceProviderData`) clears both caches

### Provider order

Order matters only where ranges overlap. `cloudflare-dns` must precede `cloudflare`, because the
resolver's IPv6 range sits inside Cloudflare's `2606:4700::/32`. GPTBot and OAI-SearchBot share
some prefixes; GPTBot is registered first and is reported for those.

## Reload integrity

A reload builds a complete snapshot of the provider's data, validates it (syntax, family, size,
non-empty), and only then copies it into the provider's existing arrays in one synchronous step
(`replaceProviderData`). A reload that fails anywhere leaves the previous data untouched, never
empty or half-replaced. The arrays are updated in place so code holding a reference to them sees
the new data.

Bundled assets are read once and hashed from the same bytes that are parsed, so the bytes checked
are the bytes used. An asset with no manifest entry, or a mismatching hash, is refused.

## SPF resolution

`analyseSpf(domain, provider)` handles both shapes an SPF record can take: `ip4:` / `ip6:`
directives written inline, and `include:` targets whose own records carry them. Reading only
includes is not enough: Google flattened `_spf.google.com` to inline directives, which silently
emptied the provider until both shapes were read.

Includes nest (`mailgun.org` → `_spf.mailgun.org` → `_spf1` / `_spf2`), so the chain is walked a
level at a time, each level resolved in parallel with `Promise.allSettled`, up to RFC 7208's
limit of 10 DNS lookups. Results are not DNSSEC-validated: [dns-security-guide.md](dns-security-guide.md).

Each name must publish exactly one SPF record (RFC 7208 §4.5). None, or several, at the root fails
the reload; at an include it counts as unresolved, so the reload is incomplete. Without this, an
include whose SPF record vanished while other TXT records stayed would shrink the provider
silently.

## Conventions

House style is enforced by lint where it can be. The house plugin adds three rules:

- `house/no-return-in-loop`: set a result and `break`; return at the end of the function
- `house/no-foreach-return`: use `for...of` with `continue` instead
- `house/no-swallowed-catch`: every `catch` uses its error (rethrows, logs, or tests a code)

Stock rules cover the rest: `id-length` (minimum 2, so `index`, not `i`), `no-empty`,
`no-unused-vars` (prefix deliberately unused parameters with `unused`), and a ban on
`process.env`. A disable comment names the rule and the reason.

Other conventions: named exports (the default export of `src/index.js` is a recorded exception
kept for compatibility), kebab-case file names, `UPPER_SNAKE` constants with units in the name
(`DEFAULT_RESULT_CACHE_TTL_MS`), and one-line docblocks on internal functions. Rationale goes in
this directory and code comments point here.

## Tests

- Test names describe behaviour. Fixtures use documentation ranges (`192.0.2.0/24`,
  `2001:db8::/32`) wherever a real provider address isn't the point of the test
- Provider tests use each provider's own `testAddresses`
- The suite makes no network calls. `test/helpers/network-fakes.js`, a Jest setup file, replaces
  `fetch` and `dns.resolveTxt` with fakes answering from `test/fixtures/` (the Stripe IP lists and
  the SPF chains for Google Workspace and Mailgun). Any other URL or host fails as a dead network
  would. Refresh the fixtures as described in [test/fixtures/README.md](../test/fixtures/README.md)
- `npm run test:live` runs the provider test-address suites against the real endpoints and DNS.
  It isn't part of `npm run check`; run it before a release, or when a provider's source changes
- `test/docs-registry.test.js` fails when the table in [providers.md](providers.md) and the
  registry disagree, including on order

## Releases

Asset refreshes and releases: [regular-maintenance.md](regular-maintenance.md). Before a release,
run `npm outdated` and `npm audit`; `npm audit --omit=dev` must be clean.
