# CLAUDE.md

Repository: public

House style: the headwall-node-ts skill. This file holds only what is specific to
trusted-network-providers.

## Project tracking

This repo is tracked in HISP Projects, project 27. Use the `hisp-projects` skill: read the
bundle at the start of a session, keep items ticked as work lands, and edit planning pages in
HISP rather than in files. `dev-notes/` is retired.

## What this is

`@headwall/trusted-network-providers`: a published npm library (plus the `trusted-lookup` CLI)
that identifies IP addresses belonging to trusted network providers (Googlebot, Stripe,
Cloudflare, PayPal, ...). Used for firewall whitelisting, rate-limit bypassing and traffic
classification. ES modules, Node ≥ 22. One runtime dependency: `ipaddr.js`.

It is a library, not a service: no config module, no environment variables. Settings arrive
through the API (`setLogLevel`, `setResultCacheTTL`, ...).

## Commands

- `npm run check`: typecheck, lint, format check, Jest and the lint-rule tests. Must pass before
  work is called done
- `npm run test:jest -- test/lru-cache.test.js`: one Jest file
- `npm run lint:fix`, `npm run format`
- `npm run build:types`: `.d.ts` into `types/` (gitignored; run by `prepublishOnly`)
- `npm run lookup -- <ip>`: the CLI from source
- `./scripts/update-assets.sh`: refresh bundled IP feeds (see Regular maintenance)

## Architecture

Full detail: [docs/development.md](docs/development.md).

- `src/index.js`: the singleton `trustedProviders` (named export, plus the default export).
  Provider registry, lifecycle EventEmitter, state per provider (ready/loading/error/stale), LRU
  cache of parsed CIDRs, TTL+LRU cache of lookup results. Lookups are synchronous: canonicalise,
  then scan providers in registration order, exact addresses then ranges; first match wins
- `src/providers/*.js`: one provider per file, exported by name (`googlebotProvider`). Types:
  static, bundled asset (`src/assets/` + `checksums.json`), HTTP API (`stripe-*`), DNS/SPF
  (`google-workspace`, `mailgun`). To add one: create the file, import it into
  `defaultProviders` in `src/index.js`, include `testAddresses`, add a row to `docs/providers.md`
- Reloads build a full snapshot and install it with `replaceProviderData()`
  (`src/utils/provider-data.js`); a failed reload keeps the previous data
- `src/types.js` holds the JSDoc typedefs; `tsc` checks `src/` and `bin/` (`checkJs`, strict)

Public API documentation: [docs/api.md](docs/api.md). CLI and exit codes: [docs/cli.md](docs/cli.md).

## Design choices

Differ from the skill's defaults deliberately:

- **JavaScript with JSDoc types**, typechecked by `tsc --noEmit` (`allowJs`, `checkJs`, `strict`,
  `noUncheckedIndexedAccess`) rather than TypeScript source. `src/` ships as-is; declarations are
  generated into `types/` at publish time
- **Jest** (existing runner), with `--experimental-vm-modules`
- **Prettier** formats; it owns whitespace, quotes and semicolons
- **`trusted-lookup` exit codes:** 0 all trusted, 1 any untrusted, 2 usage, 141 EPIPE. Exit 1 is
  "untrusted", not the skill's generic "failure", because scripts test it

## Exceptions to house rules

- **Default export of `src/index.js`.** Kept alongside the named `trustedProviders` export because
  every existing consumer imports the default. Remove only in a major release
- **Logger level `'silent'`, which mutes errors too.** A library must let its host decide what
  reaches its output (the CLI uses it to keep stdout clean). Levels are
  `silent | error | warn | info | debug`, default `error`

## Regular maintenance

The bundled-asset providers (Googlebot, Google Special Crawlers, Google User-Triggered Fetchers,
Bingbot, Applebot, GPTBot, OAI-SearchBot, ChatGPT-User, BunnyNet, FacebookBot) ship IP lists under
`src/assets/` that drift and must be refreshed monthly and before any release:
[docs/regular-maintenance.md](docs/regular-maintenance.md). Runtime providers (Stripe, Google
Workspace and Mailgun SPF) self-refresh.

`scripts/update-assets.sh` stages downloads, validates them, writes back only changed files,
regenerates `src/assets/checksums.json`, and reports by exit code: `0` no change, `10` assets
changed, `1` error (nothing written).

When asked to run maintenance:

1. Run `./scripts/update-assets.sh` and read its exit code and summary block.
2. **Exit 0:** report "no changes" and stop.
3. **Exit 1:** report the failure; do not commit. Nothing was written.
4. **Exit 10:** assets changed:
   - Review `git diff src/assets/`; sanity-check the counts (plausible deltas, not a collapse).
   - **Patch-bump** `package.json` (asset refreshes are data-only, e.g. `2.1.0` → `2.1.1`).
   - Add a dated `CHANGELOG.md` entry naming the changed assets and their count deltas.
   - Commit and tag. Paul runs `npm publish` himself; never publish.

## Commits

Conventional commit subjects: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.
