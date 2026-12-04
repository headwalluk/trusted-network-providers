/**
 * A size-bounded cache whose entries expire after a fixed TTL; evicts the least recently used
 * entry when full and removes expired entries lazily on access.
 * @template Key, Value
 */
export class TTLCache {
  /**
   * @param {number} maxSize - Maximum number of entries; a positive integer
   * @param {number} ttlMs - Lifetime of each entry in milliseconds; a positive integer
   */
  constructor(maxSize, ttlMs) {
    if (!Number.isInteger(maxSize) || maxSize <= 0) {
      throw new Error('maxSize must be a positive integer');
    }

    if (!Number.isInteger(ttlMs) || ttlMs <= 0) {
      throw new Error('ttlMs must be a positive integer');
    }

    this.maxSize = maxSize;
    this.ttlMs = ttlMs;
    /** @type {Map<Key, { value: Value, expiresAt: number }>} Insertion order doubles as recency order */
    this.cache = new Map();
  }

  /**
   * Returns the live entry for a key, deleting it if it has expired.
   * @param {Key} key
   * @returns {{ value: Value, expiresAt: number } | undefined}
   */
  liveEntry(key) {
    let entry = this.cache.get(key);
    if (entry !== undefined && Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      entry = undefined;
    }
    return entry;
  }

  /**
   * Returns a live value and marks it recently used, or undefined if absent or expired.
   * @param {Key} key
   * @returns {Value | undefined}
   */
  get(key) {
    const entry = this.liveEntry(key);
    if (entry !== undefined) {
      this.cache.delete(key);
      this.cache.set(key, entry);
    }
    return entry?.value;
  }

  /**
   * Stores a value with a fresh TTL as the most recently used, evicting the oldest entry when over size.
   * @param {Key} key
   * @param {Value} value
   */
  set(key, value) {
    this.cache.delete(key);
    this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs });

    if (this.cache.size > this.maxSize) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) {
        this.cache.delete(oldest.value);
      }
    }
  }

  /**
   * True when the key holds a live (unexpired) entry.
   * @param {Key} key
   * @returns {boolean}
   */
  has(key) {
    return this.liveEntry(key) !== undefined;
  }

  /** Removes every entry. */
  clear() {
    this.cache.clear();
  }

  /** The number of entries held, expired ones included. */
  get size() {
    return this.cache.size;
  }

  /**
   * Removes expired entries and returns how many were removed.
   * @returns {number}
   */
  prune() {
    const now = Date.now();
    let removed = 0;

    for (const [key, entry] of this.cache.entries()) {
      if (now > entry.expiresAt) {
        this.cache.delete(key);
        removed++;
      }
    }

    return removed;
  }
}
