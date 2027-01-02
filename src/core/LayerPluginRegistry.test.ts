import { describe, expect, it, vi } from 'vitest';
import type { LayerPlugin } from '../types.js';
import { LayerPluginRegistry } from './LayerPluginRegistry.js';

function fakePlugin(id: string): LayerPlugin & { unmountSpy: ReturnType<typeof vi.fn> } {
  const unmountSpy = vi.fn();
  return {
    id,
    mount: vi.fn(),
    update: vi.fn(),
    unmount: unmountSpy,
    unmountSpy,
  };
}

describe('LayerPluginRegistry', () => {
  it('registers plugins sorted by priority and filters active plugins', () => {
    const registry = new LayerPluginRegistry();
    const pHigh = fakePlugin('high');
    const pLow = fakePlugin('low');
    const pDisabled = fakePlugin('disabled');

    registry
      .register(pHigh, { priority: 20 })
      .register(pLow, { priority: 5 })
      .register(pDisabled, { priority: 10, enabled: false });

    expect(registry.list().map((e) => e.id)).toEqual(['low', 'disabled', 'high']);
    expect(registry.getActivePlugins().map((p) => p.id)).toEqual(['low', 'high']);
    expect(registry.isEnabled('low')).toBe(true);
    expect(registry.isEnabled('disabled')).toBe(false);
    expect(registry.get('missing')).toBeUndefined();
  });

  it('supports enable, disable (with unmount), toggle, unregister, and clear', () => {
    const registry = new LayerPluginRegistry();
    const onChange = vi.fn();
    const unsub = registry.subscribe(onChange);

    const p1 = fakePlugin('links');
    registry.register(p1);
    expect(onChange).toHaveBeenCalledTimes(1);

    expect(registry.disable('links')).toBe(true);
    expect(registry.disable('links')).toBe(false); // already disabled
    expect(p1.unmountSpy).toHaveBeenCalledTimes(1);
    expect(registry.getActivePlugins()).toHaveLength(0);

    expect(registry.toggle('links')).toBe(true);
    expect(registry.isEnabled('links')).toBe(true);
    expect(registry.toggle('nonexistent')).toBeUndefined();

    expect(registry.unregister('links')).toBe(true);
    expect(p1.unmountSpy).toHaveBeenCalledTimes(2);
    expect(registry.unregister('links')).toBe(false);

    const p2 = fakePlugin('redactions');
    registry.register(p2);
    registry.clear();
    expect(p2.unmountSpy).toHaveBeenCalledTimes(1);
    expect(registry.list()).toHaveLength(0);

    unsub();
    const callsBefore = onChange.mock.calls.length;
    registry.register(fakePlugin('after-unsub'));
    expect(onChange).toHaveBeenCalledTimes(callsBefore);
  });
});
