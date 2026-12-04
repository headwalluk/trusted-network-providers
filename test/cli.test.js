/**
 * trusted-lookup CLI: argument handling and exit codes, run as a real child process.
 * Lookups preload test/helpers/network-fakes.js (fixtures) or network-down.js, so none go online.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const CLI_PATH = path.join(import.meta.dirname, '../bin/lookup.js');
const PACKAGE_VERSION = JSON.parse(readFileSync(path.join(import.meta.dirname, '../package.json'), 'utf8')).version;

const NETWORK_FAKES_PATH = path.join(import.meta.dirname, 'helpers/network-fakes.js');
const NETWORK_DOWN_PATH = path.join(import.meta.dirname, 'helpers/network-down.js');
const CLI_TIMEOUT_MS = 30_000;

/**
 * Runs the CLI with the given arguments, optionally preloading a network helper.
 * @param {string[]} argumentList
 * @param {string} [preloadPath]
 */
const runCli = (argumentList, preloadPath) => {
  const preloadArguments = preloadPath ? ['--import', preloadPath] : [];
  return spawnSync(process.execPath, [...preloadArguments, CLI_PATH, ...argumentList], {
    encoding: 'utf8',
    timeout: CLI_TIMEOUT_MS,
  });
};

describe('trusted-lookup', () => {
  test('--help prints usage to stdout and exits 0', () => {
    const result = runCli(['--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^Usage: trusted-lookup/);
    expect(result.stderr).toBe('');
  });

  test('--version prints the package version and exits 0', () => {
    const result = runCli(['--version']);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(PACKAGE_VERSION);
  });

  test('no addresses is a usage error: usage on stderr, exit 2', () => {
    const result = runCli([]);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toMatch(/Usage: trusted-lookup/);
  });

  test('an unknown option is named on stderr and exits 2', () => {
    const result = runCli(['--bogus', '192.0.2.1']);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/Unknown option: --bogus/);
  });

  describe('lookups', () => {
    test('a trusted address prints its provider and exits 0, with no warning', () => {
      const result = runCli(['34.237.253.141'], NETWORK_FAKES_PATH);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(/34\.237\.253\.141 +✅ Stripe API/);
      expect(result.stderr).toMatch(/Loading providers\.\.\. done \(\d+ providers/);
      expect(result.stderr).not.toMatch(/Warning/);
    });

    test('an untrusted address exits 1', () => {
      const result = runCli(['34.237.253.141', '192.0.2.1'], NETWORK_FAKES_PATH);
      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/192\.0\.2\.1 +❌ not trusted/);
    });

    test('providers that failed to load are named on stderr; stdout and exit codes are unchanged', () => {
      const result = runCli(['66.249.66.87', '34.237.253.141'], NETWORK_DOWN_PATH);
      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/66\.249\.66\.87 +✅ Googlebot/);
      expect(result.stdout).toMatch(/34\.237\.253\.141 +❌ not trusted/);
      expect(result.stderr).toMatch(/Warning: 4 providers failed to load/);
      for (const providerName of ['Stripe API', 'Stripe Webhooks', 'Google Workspace', 'Mailgun']) {
        expect(result.stderr).toContain(`  ${providerName}: `);
      }
    });
  });
});
