#!/usr/bin/env node

/**
 * trusted-lookup: reports which trusted provider, if any, each IP address belongs to (docs/cli.md).
 */

import { readFile } from 'node:fs/promises';
import { errorMessage } from '../src/errors.js';
import { PROVIDER_STATE_ERROR, trustedProviders } from '../src/index.js';

const EXIT_CODES = Object.freeze({
  allTrusted: 0,
  someUntrusted: 1,
  usage: 2,
});

// 128 + SIGPIPE: the reader closed stdout early
const EXIT_CODE_BROKEN_PIPE = 141;

const PACKAGE_JSON_URL = new URL('../package.json', import.meta.url);
const ADDRESS_COLUMN_WIDTH = 24;
const MS_PER_SECOND = 1000;

const ANSI = Object.freeze({ reset: '\x1b[0m', green: '\x1b[32m', red: '\x1b[31m' });

const USAGE = `Usage: trusted-lookup [--help] [--version] <ip> [ip...]

  Check whether IP addresses belong to a known trusted provider.

Exit codes: 0 all trusted, 1 any untrusted, 2 usage error.

Examples:
  trusted-lookup 66.249.66.87
  trusted-lookup 66.249.66.87 192.0.2.1
`;

/**
 * Wraps text in an ANSI colour when stdout is a terminal.
 * @param {string} text
 * @param {string} colour
 * @returns {string}
 */
const paint = (text, colour) => (process.stdout.isTTY ? `${colour}${text}${ANSI.reset}` : text);

/**
 * Returns the package version from package.json.
 * @returns {Promise<string>}
 */
const readVersion = async () => JSON.parse(await readFile(PACKAGE_JSON_URL, 'utf8')).version;

/**
 * Writes a warning to stderr naming each provider whose data failed to load.
 */
const reportFailedProviders = () => {
  const failures = [];
  for (const provider of trustedProviders.getAllProviders()) {
    const status = trustedProviders.getProviderStatus(provider.name);
    if (status?.state === PROVIDER_STATE_ERROR) {
      failures.push(`  ${provider.name}: ${errorMessage(status.lastError)}\n`);
    }
  }

  if (failures.length > 0) {
    const plural = failures.length === 1 ? 'provider' : 'providers';
    process.stderr.write(
      `Warning: ${failures.length} ${plural} failed to load; their addresses may show as not trusted:\n${failures.join('')}`
    );
  }
};

/**
 * Looks up each address, writes one result line per address, and returns the exit code.
 * @param {string[]} addresses
 * @returns {Promise<number>}
 */
const lookUpAddresses = async (addresses) => {
  trustedProviders.setLogLevel('silent');
  trustedProviders.loadDefaultProviders();

  const startedAt = performance.now();
  process.stderr.write('Loading providers... ');
  await trustedProviders.reloadAll();
  const elapsedSeconds = ((performance.now() - startedAt) / MS_PER_SECOND).toFixed(1);
  process.stderr.write(`done (${trustedProviders.getAllProviders().length} providers, ${elapsedSeconds}s)\n`);
  reportFailedProviders();

  let hasUntrusted = false;
  for (const address of addresses) {
    const provider = trustedProviders.getTrustedProvider(address);
    const paddedAddress = address.padEnd(ADDRESS_COLUMN_WIDTH);
    if (provider) {
      process.stdout.write(`${paddedAddress} ${paint(`✅ ${provider}`, ANSI.green)}\n`);
    } else {
      process.stdout.write(`${paddedAddress} ${paint('❌ not trusted', ANSI.red)}\n`);
      hasUntrusted = true;
    }
  }

  return hasUntrusted ? EXIT_CODES.someUntrusted : EXIT_CODES.allTrusted;
};

/**
 * Runs the CLI against its arguments and returns the exit code.
 * @param {string[]} argumentList
 * @returns {Promise<number>}
 */
const main = async (argumentList) => {
  const unknownOptions = argumentList.filter(
    (argument) => argument.startsWith('-') && argument !== '--help' && argument !== '--version'
  );

  let exitCode;
  if (argumentList.includes('--help')) {
    process.stdout.write(USAGE);
    exitCode = EXIT_CODES.allTrusted;
  } else if (argumentList.includes('--version')) {
    process.stdout.write(`${await readVersion()}\n`);
    exitCode = EXIT_CODES.allTrusted;
  } else if (unknownOptions.length > 0 || argumentList.length === 0) {
    for (const option of unknownOptions) {
      process.stderr.write(`Unknown option: ${option}\n`);
    }
    process.stderr.write(USAGE);
    exitCode = EXIT_CODES.usage;
  } else {
    exitCode = await lookUpAddresses(argumentList);
  }

  return exitCode;
};

process.stdout.on('error', (error) => {
  if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EPIPE') {
    throw error;
  }
  // Nothing more can reach a closed pipe, so exiting is the only option here (docs/cli.md)
  process.exit(EXIT_CODE_BROKEN_PIPE);
});

process.exitCode = await main(process.argv.slice(2));
