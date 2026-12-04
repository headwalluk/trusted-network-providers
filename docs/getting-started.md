# Getting started

For developers adding the library to an application.

## Requirements

- Node.js 22 or later
- ES modules (`import`); the package has no CommonJS build. Upgrading from v1: [migration-v1-to-v2.md](migration-v1-to-v2.md)

## Install

```bash
npm install @headwall/trusted-network-providers
```

## First lookup

```javascript
import { trustedProviders } from '@headwall/trusted-network-providers';

// Register the built-in providers (Googlebot, Stripe, PayPal, Cloudflare, ...)
trustedProviders.loadDefaultProviders();

// Load their data: bundled feeds, HTTPS APIs and DNS SPF records
await trustedProviders.reloadAll();

trustedProviders.getTrustedProvider('66.249.66.87'); // 'Googlebot'
trustedProviders.getTrustedProvider('192.0.2.1'); // null
trustedProviders.isTrusted('66.249.66.87'); // true
```

The default export (`import trustedProviders from ...`) is the same object and remains supported.

Lookups are synchronous once `reloadAll()` has resolved. Every function is described in [api.md](api.md).

## Use cases

- **Firewalls and blocklists:** filter trusted addresses out before they are blocked
- **Rate limiting:** exempt crawlers and payment webhooks
- **Access control:** let known services through a security layer
- **Traffic analysis:** label requests by the network they came from

## Example: Express middleware

```javascript
import express from 'express';
import { trustedProviders } from '@headwall/trusted-network-providers';

trustedProviders.loadDefaultProviders();
await trustedProviders.reloadAll();

const app = express();

app.use((request, response, next) => {
  const provider = trustedProviders.getTrustedProvider(request.ip);
  if (provider) {
    request.trustedProvider = provider; // skip rate limiting, etc.
  }
  next();
});
```

## Example: a long-running service

Runtime providers (Stripe, Google Workspace, Mailgun) refresh only when `reloadAll()` runs, so a
service that stays up should call it periodically and watch for failures.

```javascript
import { trustedProviders } from '@headwall/trusted-network-providers';

const RELOAD_INTERVAL_MS = 24 * 60 * 60 * 1000;
const STALENESS_CHECK_INTERVAL_MS = 60 * 60 * 1000;

trustedProviders.setLogLevel('warn');
trustedProviders.loadDefaultProviders();
await trustedProviders.reloadAll();

trustedProviders.on('reload:error', ({ provider, error }) => {
  console.error(`${provider} reload failed:`, error);
});

trustedProviders.on('stale', ({ provider }) => {
  console.warn(`${provider} is stale`);
});

setInterval(() => trustedProviders.reloadAll(), RELOAD_INTERVAL_MS);
setInterval(() => trustedProviders.checkStaleness(), STALENESS_CHECK_INTERVAL_MS);
```

A failed reload of a built-in provider keeps its previous data; see
[api.md](api.md#reload-behaviour), which also covers custom providers.

## Example: a custom provider

```javascript
trustedProviders.addProvider({
  name: 'My Office',
  testAddresses: ['192.0.2.10'],
  ipv4: { addresses: ['192.0.2.10'], ranges: ['198.51.100.0/24'] },
  ipv6: { ranges: ['2001:db8::/32'] },
});
```

Absent pools and lists default to empty. Validation rules: [api.md](api.md#addproviderprovider).
