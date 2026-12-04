# trusted-network-providers

[![npm version](https://badge.fury.io/js/%40headwall%2Ftrusted-network-providers.svg)](https://www.npmjs.com/package/@headwall/trusted-network-providers)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen)](https://nodejs.org/)

A small Node.js library that tells you whether an IP address belongs to a trusted network
provider: search engine crawlers (Googlebot, Bingbot, Applebot), payment processors (Stripe,
PayPal), mail services, CDNs and public DNS resolvers.

It is for anyone running a firewall, rate limiter or blocklist who needs to avoid blocking
legitimate traffic. Lookups are synchronous and cached; provider data comes from checksummed
bundled feeds, the providers' own HTTPS endpoints and DNS SPF records.

```bash
npm install @headwall/trusted-network-providers
```

```javascript
import { trustedProviders } from '@headwall/trusted-network-providers';

trustedProviders.loadDefaultProviders();
await trustedProviders.reloadAll();

trustedProviders.getTrustedProvider('66.249.66.87'); // 'Googlebot'
trustedProviders.getTrustedProvider('192.0.2.1'); // null
```

A `trusted-lookup` command does the same from the shell.

## Documentation

**Using the library**

- [Getting started](docs/getting-started.md): installation, first lookup, integration examples
- [API reference](docs/api.md): every function, lifecycle events, caching, logging, categories
- [CLI](docs/cli.md): `trusted-lookup`, its options and exit codes
- [Built-in providers](docs/providers.md): what each provider covers and where its data comes from
- [Security](docs/security.md) and [DNS security](docs/dns-security-guide.md): how external data is protected, and hardening the SPF-based providers
- [Migrating from v1](docs/migration-v1-to-v2.md)

**Working on the library**

- [Development](docs/development.md): architecture, conventions, the check script
- [Regular maintenance](docs/regular-maintenance.md): refreshing the bundled IP feeds
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## Licence

MIT. Copyright (c) 2024 Paul Faulkner. See [LICENSE](LICENSE).
