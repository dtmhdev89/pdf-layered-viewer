import { describe, expect, it, vi } from 'vitest';
import { LruBitmapCache } from './LruBitmapCache.js';

describe('LruBitmapCache', () => {
  it('evicts least-recently-used entry and invokes onEvict hook', () => {
    const onEvict = vi.fn();
    const cache = new LruBitmapCache<string, { id: string }>({ maxEntries: 2, onEvict });

    cache.set('p1', { id: 'one' });
    cache.set('p2', { id: 'two' });
    // Promote p1 so p2 becomes least-recently-used
    expect(cache.get('p1')?.id).toBe('one');

    cache.set('p3', { id: 'three' });
    expect(cache.size).toBe(2);
    expect(cache.has('p2')).toBe(false);
    expect(cache.has('p1')).toBe(true);
    expect(cache.has('p3')).toBe(true);
    expect(onEvict).toHaveBeenCalledWith('p2', { id: 'two' });
  });

  it('invokes onEvict on replacement, delete, and clear', () => {
    const onEvict = vi.fn();
    const cache = new LruBitmapCache<string, number>({ maxEntries: 3, onEvict });

    cache.set('a', 1);
    cache.set('a', 2);
    expect(onEvict).toHaveBeenCalledWith('a', 1);

    expect(cache.delete('missing')).toBe(false);
    expect(cache.delete('a')).toBe(true);
    expect(onEvict).toHaveBeenCalledWith('a', 2);

    cache.set('b', 3);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(onEvict).toHaveBeenCalledWith('b', 3);
  });
});
