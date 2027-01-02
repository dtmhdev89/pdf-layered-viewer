import type { LayerPlugin } from '../types.js';

export interface LayerPluginEntry {
  readonly id: string;
  readonly plugin: LayerPlugin;
  /** Whether the plugin is currently active. */
  enabled: boolean;
  /** Lower values mount earlier (behind higher values). @default 0 */
  priority: number;
}

export interface RegisterPluginOptions {
  /** Initial enabled state. @default true */
  enabled?: boolean;
  /** Mount order priority (lower mounts earlier). @default 0 */
  priority?: number;
}

/**
 * Framework-agnostic registry for managing custom and built-in `LayerPlugin`
 * instances by ID (register, enable/disable, toggle, priority ordering, and
 * reactive subscriptions).
 *
 * @example
 * ```ts
 * import { LayerPluginRegistry, LinkLayer } from 'pdf-layered-viewer';
 *
 * const registry = new LayerPluginRegistry();
 * registry.register(new LinkLayer({ getLinks: async () => [] }), { priority: 10 });
 * registry.disable('pdf-link-layer');
 * const active = registry.getActivePlugins();
 * ```
 */
export class LayerPluginRegistry {
  private entries = new Map<string, LayerPluginEntry>();
  private listeners = new Set<() => void>();

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  /** Registers a plugin (replacing any existing plugin with the same `id`). */
  register(plugin: LayerPlugin, options: RegisterPluginOptions = {}): this {
    this.entries.set(plugin.id, {
      id: plugin.id,
      plugin,
      enabled: options.enabled ?? true,
      priority: options.priority ?? 0,
    });
    this.notify();
    return this;
  }

  /** Removes a plugin by ID and unmounts it cleanly if requested. */
  unregister(id: string, unmount = true): boolean {
    const existing = this.entries.get(id);
    if (!existing) return false;
    this.entries.delete(id);
    if (unmount) existing.plugin.unmount();
    this.notify();
    return true;
  }

  /** Returns the registered entry for `id`, if present. */
  get(id: string): LayerPluginEntry | undefined {
    return this.entries.get(id);
  }

  /** Checks whether a plugin is registered and currently enabled. */
  isEnabled(id: string): boolean {
    return Boolean(this.entries.get(id)?.enabled);
  }

  /** Enables a registered plugin by ID. */
  enable(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry || entry.enabled) return false;
    entry.enabled = true;
    this.notify();
    return true;
  }

  /** Disables a registered plugin by ID (and unmounts it cleanly by default). */
  disable(id: string, unmount = true): boolean {
    const entry = this.entries.get(id);
    if (!entry || !entry.enabled) return false;
    entry.enabled = false;
    if (unmount) entry.plugin.unmount();
    this.notify();
    return true;
  }

  /** Toggles a registered plugin's enabled state and returns the new state. */
  toggle(id: string): boolean | undefined {
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    if (entry.enabled) {
      this.disable(id);
      return false;
    }
    this.enable(id);
    return true;
  }

  /** Lists all registered entries sorted by ascending `priority`. */
  list(): LayerPluginEntry[] {
    return Array.from(this.entries.values()).sort((a, b) => a.priority - b.priority);
  }

  /** Returns enabled `LayerPlugin` instances sorted by ascending `priority`. */
  getActivePlugins(): LayerPlugin[] {
    return this.list()
      .filter((entry) => entry.enabled)
      .map((entry) => entry.plugin);
  }

  /** Subscribes to registry changes (returns an unsubscribe function). */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Unmounts and clears all registered plugins. */
  clear(unmount = true): void {
    if (unmount) {
      for (const entry of this.entries.values()) {
        entry.plugin.unmount();
      }
    }
    this.entries.clear();
    this.notify();
  }
}
