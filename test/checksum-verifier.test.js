/**
 * Checksum Verifier Tests
 *
 * Tests for checksum verification utilities
 */

import { loadChecksums, getExpectedChecksum } from '../src/utils/checksum-verifier.js';

describe('Checksum Verifier', () => {
  describe('loadChecksums()', () => {
    test('should load checksums from checksums.json', async () => {
      const checksums = await loadChecksums();

      expect(checksums).toBeDefined();
      expect(checksums.providers).toBeDefined();
      expect(typeof checksums.providers).toBe('object');
    });

    test('should cache checksums after first load', async () => {
      const checksums1 = await loadChecksums();
      const checksums2 = await loadChecksums();

      // Should return the same object reference (cached)
      expect(checksums1).toBe(checksums2);
    });

    test('should have checksums for known providers', async () => {
      const checksums = await loadChecksums();

      // Check for some known providers
      expect(checksums.providers.googlebot).toBeDefined();
      expect(checksums.providers.googlebot.sha256).toBeDefined();
      expect(typeof checksums.providers.googlebot.sha256).toBe('string');
    });
  });

  describe('getExpectedChecksum()', () => {
    test('should return checksum for valid provider', async () => {
      const checksum = await getExpectedChecksum('googlebot');

      expect(checksum).toBeDefined();
      expect(typeof checksum).toBe('string');
      expect(checksum.length).toBe(64); // SHA-256 is 64 hex chars
    });

    test('should return null for unknown provider', async () => {
      const checksum = await getExpectedChecksum('nonexistent-provider');

      expect(checksum).toBeNull();
    });
  });
});
