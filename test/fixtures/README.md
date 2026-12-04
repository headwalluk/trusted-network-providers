# Test fixtures

Captured responses from the external sources the providers read at run time.
`test/helpers/network-fakes.js` serves them in place of the network for every Jest suite
([docs/development.md](../../docs/development.md#tests)). They are stored exactly as captured, so
Prettier skips them.

| File                            | Source                                                        | Served to                     |
| ------------------------------- | ------------------------------------------------------------- | ----------------------------- |
| `stripe-api-response.json`      | `https://stripe.com/files/ips/ips_api.json`                   | `fetch`, Stripe API           |
| `stripe-webhooks-response.json` | `https://stripe.com/files/ips/ips_webhooks.json`              | `fetch`, Stripe Webhooks      |
| `spf-records.json`              | TXT records for `_spf.google.com`, `mailgun.org` and includes | `dns.resolveTxt`, SPF parsing |

## Refreshing

When a provider's source changes, or its `testAddresses` stop matching the fixture:

```bash
curl -sS --fail https://stripe.com/files/ips/ips_api.json -o test/fixtures/stripe-api-response.json
curl -sS --fail https://stripe.com/files/ips/ips_webhooks.json -o test/fixtures/stripe-webhooks-response.json
node scripts/snapshot-spf-fixture.mjs > test/fixtures/spf-records.json
```

Then run `npm run check` and `npm run test:live`. Fixtures last refreshed 4 Dec 2026.
