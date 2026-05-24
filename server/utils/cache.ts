/**
 * Generic in-memory TTL (time-to-live) cache backed by a Map.
 *
 * Entries are lazily evicted: an expired entry is deleted when it is
 * next accessed via `get`, `has`, `getAll`, or `size`.
 *
 * @example
 * ```ts
 * const cache = new TTLCache<StudentData>(60_000); // 60-second TTL
 * cache.set('stu-1', studentData);
 * const data = cache.get('stu-1'); // undefined after 60 s
 * ```
 */

interface CacheEntry<T> {
  value: T;
  /** Epoch-ms when the entry was stored. */
  storedAt: number;
}

export class TTLCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  /**
   * @param ttlMs Time-to-live in milliseconds. Entries older than this
   *              are considered expired.
   * @param maxSize Maximum number of entries allowed in the cache.
   */
  constructor(
    private readonly ttlMs: number,
    private readonly maxSize: number = 500
  ) {}

  // ─── public api ──────────────────────────────────────────────

  /** Store (or overwrite) a value under `key`. */
  set(key: string, value: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    
    this.store.set(key, { value, storedAt: Date.now() });

    // Evict oldest (least recently used) if size exceeds maxSize
    if (this.store.size > this.maxSize) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
  }

  /**
   * Retrieve a value by key.
   * Returns `undefined` and deletes the entry if it has expired.
   */
  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;

    if (this.isExpired(entry)) {
      this.store.delete(key);
      return undefined;
    }

    // Move to end for LRU (most recently used) while keeping original TTL expiration timestamp
    const value = entry.value;
    this.store.delete(key);
    this.store.set(key, { value, storedAt: entry.storedAt });

    return value;
  }

  /**
   * Check whether a non-expired entry exists for `key`.
   * Does NOT return the value — use `get` for that.
   */
  has(key: string): boolean {
    const entry = this.store.get(key);
    if (!entry) return false;

    if (this.isExpired(entry)) {
      this.store.delete(key);
      return false;
    }

    return true;
  }

  /** Remove a single entry. */
  delete(key: string): void {
    this.store.delete(key);
  }

  /** Remove **all** entries (expired or not). */
  clear(): void {
    this.store.clear();
  }

  /**
   * Return a `Map` of every non-expired entry.
   * Expired entries are evicted as a side-effect.
   */
  getAll(): Map<string, T> {
    const result = new Map<string, T>();

    for (const [key, entry] of this.store) {
      if (this.isExpired(entry)) {
        this.store.delete(key);
      } else {
        result.set(key, entry.value);
      }
    }

    return result;
  }

  /** Count of non-expired entries (evicts expired ones as a side-effect). */
  get size(): number {
    // Reuse getAll so we don't duplicate eviction logic.
    return this.getAll().size;
  }

  // ─── internals ───────────────────────────────────────────────

  /** Returns `true` when the entry's age exceeds the configured TTL. */
  private isExpired(entry: CacheEntry<T>): boolean {
    return Date.now() - entry.storedAt > this.ttlMs;
  }
}
