export interface LruBitmapCacheOptions<K, V> {
  /** Maximum number of entries kept in cache before evicting least-recently-used. @default 24 */
  maxEntries?: number;
  /** Optional cleanup hook invoked when an entry is evicted or cleared (e.g. zeroing a canvas). */
  onEvict?: (key: K, value: V) => void;
}

/**
 * Simple Least-Recently-Used (LRU) cache designed for rendered PDF page bitmaps
 * and thumbnails so viewers handle 500+ page documents without leaking memory.
 *
 * @example
 * ```ts
 * import { LruBitmapCache } from 'pdf-layered-viewer';
 *
 * const cache = new LruBitmapCache<string, HTMLCanvasElement>({
 *   maxEntries: 30,
 *   onEvict: (_k, canvas) => {
 *     canvas.width = 0;
 *     canvas.height = 0;
 *   },
 * });
 * ```
 */
export class LruBitmapCache<K, V> {
  private map = new Map<K, V>();
  private maxEntries: number;
  private onEvict?: (key: K, value: V) => void;

  constructor(options: LruBitmapCacheOptions<K, V> = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? 24);
    this.onEvict = options.onEvict;
  }

  get size(): number {
    return this.map.size;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key) as V;
    // Promote entry to most-recently-used
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      const prev = this.map.get(key) as V;
      this.map.delete(key);
      if (prev !== value) this.onEvict?.(key, prev);
    }
    this.map.set(key, value);
    while (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value as K;
      const oldestValue = this.map.get(oldestKey) as V;
      this.map.delete(oldestKey);
      this.onEvict?.(oldestKey, oldestValue);
    }
  }

  delete(key: K): boolean {
    if (!this.map.has(key)) return false;
    const value = this.map.get(key) as V;
    this.map.delete(key);
    this.onEvict?.(key, value);
    return true;
  }

  clear(): void {
    if (this.onEvict) {
      for (const [key, value] of this.map.entries()) {
        this.onEvict(key, value);
      }
    }
    this.map.clear();
  }
}
