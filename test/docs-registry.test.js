/**
 * The provider table in docs/providers.md must list every built-in provider, in registration order.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { trustedProviders } from '../src/index.js';

const PROVIDERS_DOC_PATH = path.join(import.meta.dirname, '../docs/providers.md');
const TABLE_SECTION_HEADING = '## Provider Reference';
const TABLE_HEADER_ROW_COUNT = 2;

/** Returns the Provider column of the first table under the Provider Reference heading. */
const documentedProviderNames = () => {
  const [, afterHeading = ''] = readFileSync(PROVIDERS_DOC_PATH, 'utf8').split(TABLE_SECTION_HEADING);
  const lines = afterHeading.split('\n');
  const tableStart = lines.findIndex((line) => line.startsWith('|'));
  const tableEnd = lines.findIndex((line, index) => index > tableStart && !line.startsWith('|'));
  const tableRows = lines.slice(tableStart, tableEnd).slice(TABLE_HEADER_ROW_COUNT);
  return tableRows.map((row) => row.split('|')[1]?.trim() ?? '');
};

describe('docs/providers.md', () => {
  beforeAll(() => {
    trustedProviders.loadDefaultProviders();
  });

  afterAll(() => {
    for (const provider of trustedProviders.getAllProviders()) {
      trustedProviders.deleteProvider(provider.name);
    }
  });

  test('the provider table lists every built-in provider, in registration order', () => {
    const registeredNames = trustedProviders.getAllProviders().map((provider) => provider.name);
    expect(documentedProviderNames()).toEqual(registeredNames);
  });
});
