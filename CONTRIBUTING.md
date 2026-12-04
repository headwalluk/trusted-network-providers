# Contributing to trusted-network-providers

Issues and pull requests are welcome on
[GitHub](https://github.com/headwalluk/trusted-network-providers/issues). Report security
problems privately to the maintainer rather than in a public issue.

## Setup

Node.js 22 or later.

```bash
git clone https://github.com/YOUR_USERNAME/trusted-network-providers.git
cd trusted-network-providers
npm install
npm run check
```

`npm run check` runs the typecheck, lint, format check and every test. It must pass before a pull
request is opened. Some test suites reach the live Stripe endpoints and DNS, so they need network
access.

## Making a change

- Read [docs/development.md](docs/development.md) first: architecture, conventions and the
  lint rules that enforce them
- Adding a provider: [docs/providers.md](docs/providers.md#adding-a-custom-provider)
- Refreshing bundled feeds: [docs/regular-maintenance.md](docs/regular-maintenance.md)
- Add tests for new behaviour, with test names that describe it
- Update the matching page under `docs/` and add an entry under `[Unreleased]` in
  `CHANGELOG.md`, in the same change

## Commits and pull requests

Conventional commit subjects: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.

```
fix: keep previous SPF data when an include fails to resolve
```

Keep each pull request to one concern, explain the change in its description, and reference any
related issue (`Fixes #42`).

## Licence

By contributing, you agree that your contributions are licensed under the MIT licence.
