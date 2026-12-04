/**
 * A size-bounded cache that evicts the least recently used entry when full.
 * @template Key, Value
 */
export class LRUCache {
  /**
   * @param {number} maxSize - Maximum number of entries; a positive integer
   */
  constructor(maxSize) {
    if (!Number.isInteger(maxSize) || maxSize <= 0) {
      throw new Error('maxSize must be a positive integer');
    }

    this.maxSize = maxSize;
    /** @type {Map<Key, Value>} Insertion order doubles as recency order */
    this.cache = new Map();
  }

  /**
   * Returns a value and marks it recently used, or undefined if absent.
   * @param {Key} key
   * @returns {Value | undefined}
   */
  get(key) {
    const value = this.cache.get(key);
    if (this.cache.has(key)) {
      this.cache.delete(key);
      this.cache.set(key, /** @type {Value} */ (value));
    }
    return value;
  }

  /**
   * Stores a value as the most recently used, evicting the oldest entry when over size.
   * @param {Key} key
   * @param {Value} value
   */
  set(key, value) {
    this.cache.delete(key);
    this.cache.set(key, value);

    if (this.cache.size > this.maxSize) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) {
        this.cache.delete(oldest.value);
      }
    }
  }

  /**
   * True when the key is present.
   * @param {Key} key
   * @returns {boolean}
   */
  has(key) {
    return this.cache.has(key);
  }

  /** Removes every entry. */
  clear() {
    this.cache.clear();
  }

  /** The number of entries held. */
  get size() {
    return this.cache.size;
  }
}
