/**
 * trusted-lookup CLI: argument handling and exit codes, run as a real child process.
 * Paths that load providers need the network, so only the usage paths are covered here.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const CLI_PATH = path.join(import.meta.dirname, '../bin/lookup.js');
const PACKAGE_VERSION = JSON.parse(readFileSync(path.join(import.meta.dirname, '../package.json'), 'utf8')).version;

/** Runs the CLI with the given arguments and returns its exit status and output. */
const runCli = (argumentList) => spawnSync(process.execPath, [CLI_PATH, ...argumentList], { encoding: 'utf8' });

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
});
