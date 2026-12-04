# DNS Security Guide

Two built-in providers, **Google Workspace** and **Mailgun**, build their IP ranges from DNS SPF
records each time `reloadAll()` runs. Every other provider is static, a bundled asset with a
checked SHA-256, or fetched over HTTPS. This guide covers what can go wrong with those DNS lookups
and what actually reduces the risk.

## The risk

A forged DNS answer (cache poisoning, or a compromised resolver on the path) could add an
attacker's ranges to Google Workspace or Mailgun. Their addresses would then pass `isTrusted()`
until the next successful reload.

What the library already does:

- A reload that resolves no ranges, or leaves any `include:` unresolved, is rejected. The previous
  data stays in place, and `reload:error` is emitted
- SPF resolution stops at RFC 7208's limit of 10 DNS lookups
- Results are not cached across restarts; each reload asks DNS again

None of this can detect a well-formed forged record. That needs one of the measures below.

## DNSSEC does not protect these lookups

A DNSSEC-validating resolver protects only answers from signed zones. As of December 2026
**neither `google.com` nor `mailgun.org` is DNSSEC-signed**. Neither has a DS record, so a
validating resolver classes their answers as insecure and returns them unchecked. Switching to
`1.1.1.1`, `8.8.8.8` or `9.9.9.9` for validation therefore changes nothing for these two
providers.

Check the current position yourself. An empty answer means the zone is unsigned:

```bash
dig +short DS google.com
dig +short DS mailgun.org
```

Node's `node:dns` resolver does not validate DNSSEC itself, and the library does not look at the
AD flag. If either zone is signed in future, a validating resolver that you trust becomes useful
for that provider.

## What does help

### 1. Drop the providers you don't need

With both unregistered, the library makes no DNS queries at all:

```javascript
trustedProviders.loadDefaultProviders();
trustedProviders.deleteProvider('Google Workspace');
trustedProviders.deleteProvider('Mailgun');
await trustedProviders.reloadAll();
```

### 2. Resolve through a resolver you control

A caching resolver on the host or in your own network (Unbound, for example) is the shortest
path to defend. It is a harder target for off-path poisoning than a shared upstream. Point the
library's lookups at it from the host application:

```javascript
import dns from 'node:dns/promises';

dns.setServers(['127.0.0.1']);
```

`dns.setServers()` applies to the whole process: it changes every `dns.resolve*()` call, though
not `dns.lookup()` or the hostname lookups behind `fetch()`. Don't edit `/etc/resolv.conf` for
this. Hosts running systemd-resolved or NetworkManager rewrite it, and the change affects every
program on the host.

### 3. Pin a reviewed copy

To make no DNS queries at run time but keep the ranges, resolve once, review the result, and
register it as a static provider of your own:

```javascript
// Once, offline: print the ranges for review
trustedProviders.loadDefaultProviders();
await trustedProviders.reloadAll();
const workspace = trustedProviders.getAllProviders().find((provider) => provider.name === 'Google Workspace');
console.log(JSON.stringify({ ipv4: workspace.ipv4, ipv6: workspace.ipv6 }, null, 2));
```

```javascript
// At run time: replace the DNS-backed provider with the reviewed snapshot
import pinnedWorkspace from './google-workspace-pinned.json' with { type: 'json' };

trustedProviders.loadDefaultProviders();
trustedProviders.deleteProvider('Google Workspace');
trustedProviders.addProvider({ name: 'Google Workspace (pinned)', ...pinnedWorkspace });
await trustedProviders.reloadAll();
```

The snapshot goes out of date as Google changes its record, so refresh and review it on a
schedule. `./scripts/update-assets.sh` does not do this: it refreshes the bundled assets listed in
[providers.md](providers.md), and the SPF providers are not among them.

### 4. Watch for unexpected change

A forged record usually changes the range count, and that change can be detected. Compare each
reload with the last one and alert on a large change:

```javascript
const ALERT_CHANGE_RATIO = 0.5;
const rangeCounts = new Map();

trustedProviders.on('reload:success', ({ provider }) => {
  const current = trustedProviders.getAllProviders().find((entry) => entry.name === provider);
  if (current) {
    const count = current.ipv4.ranges.length + current.ipv6.ranges.length;
    const previous = rangeCounts.get(provider);
    if (previous !== undefined && Math.abs(count - previous) > previous * ALERT_CHANGE_RATIO) {
      console.warn(`${provider}: range count changed from ${previous} to ${count}`);
    }
    rangeCounts.set(provider, count);
  }
});
```

Listen for `reload:error` too: a provider that keeps failing goes `stale` (see
[api.md](api.md)).

## Checking a running setup

A count of zero means the SPF lookup resolved nothing; check the resolver:

```bash
node --input-type=module -e "
import { trustedProviders } from '@headwall/trusted-network-providers';
trustedProviders.loadDefaultProviders();
await trustedProviders.reloadAll();
for (const name of ['Google Workspace', 'Mailgun']) {
  const provider = trustedProviders.getAllProviders().find((entry) => entry.name === name);
  console.log(name, provider.ipv4.ranges.length + provider.ipv6.ranges.length, 'ranges');
}
"
```

Check the range count, not a single hardcoded address. The SPF records are Google's and Mailgun's
to change, so any address named here could stop being theirs.

## Which to use

| Situation                                    | Approach                                                      |
| -------------------------------------------- | ------------------------------------------------------------- |
| You don't need mail-provider classification  | Drop the providers (1)                                        |
| Trust decisions open firewall or rate limits | Pin a reviewed copy (3), or own resolver (2) + monitoring (4) |
| Classification or logging only               | Defaults, with monitoring (4)                                 |

## Further reading

- [RFC 7208: Sender Policy Framework](https://datatracker.ietf.org/doc/html/rfc7208)
- [How DNSSEC works](https://www.cloudflare.com/dns/dnssec/how-dnssec-works/)
- [Node.js `dns.setServers()`](https://nodejs.org/api/dns.html#dnspromisessetserversservers)
