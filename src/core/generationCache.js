/**
 * Bounded in-memory generation cache for the service worker.
 * Validates the panel snapshot shape and evicts least-recently-used pages.
 */

export const GENERATION_CACHE_MAX_ENTRIES = 24;
export const GENERATION_CACHE_MAX_BYTES = 8_000_000;

const ARRAY_FIELDS = ["palette", "gradients", "fonts", "images", "icons"];

/**
 * @param {unknown} cache
 * @returns {number}
 */
export function estimateCacheBytes(cache) {
  try {
    return JSON.stringify(cache).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * Keep only the generation snapshot fields the panel actually restores.
 * @param {unknown} cache
 * @returns {object | null}
 */
export function normalizeGenerationCache(cache) {
  if (!cache || typeof cache !== "object" || Array.isArray(cache)) return null;

  const record = /** @type {Record<string, unknown>} */ (cache);
  const dismissedSrc =
    record.dismissed && typeof record.dismissed === "object" && !Array.isArray(record.dismissed)
      ? /** @type {Record<string, unknown>} */ (record.dismissed)
      : {};

  const normalized = {
    pageKey: typeof record.pageKey === "string" ? record.pageKey : null,
    rawExtraction:
      record.rawExtraction && typeof record.rawExtraction === "object"
        ? record.rawExtraction
        : null,
    rawAssets:
      record.rawAssets && typeof record.rawAssets === "object" ? record.rawAssets : null,
    dismissed: {
      colors: Boolean(dismissedSrc.colors),
      fonts: Boolean(dismissedSrc.fonts),
      images: Boolean(dismissedSrc.images),
      icons: Boolean(dismissedSrc.icons)
    }
  };

  for (const field of ARRAY_FIELDS) {
    const value = record[field];
    if (value === undefined) {
      normalized[field] = [];
      continue;
    }
    if (!Array.isArray(value)) return null;
    normalized[field] = value;
  }

  return normalized;
}

/**
 * @param {Iterable<string>} keys
 * @param {number} tabId
 * @returns {string[]}
 */
export function cacheKeysForTab(keys, tabId) {
  const prefix = `${tabId}::`;
  const matched = [];
  for (const key of keys) {
    if (typeof key === "string" && key.startsWith(prefix)) matched.push(key);
  }
  return matched;
}

/**
 * Map-like LRU cache with entry and byte caps.
 * @param {{ maxEntries?: number, maxBytes?: number }} [options]
 */
export function createBoundedGenerationCache(options = {}) {
  const maxEntries = options.maxEntries || GENERATION_CACHE_MAX_ENTRIES;
  const maxBytes = options.maxBytes || GENERATION_CACHE_MAX_BYTES;
  const store = new Map();
  const sizes = new Map();
  let totalBytes = 0;

  function drop(key) {
    if (!store.has(key)) return;
    totalBytes -= sizes.get(key) || 0;
    store.delete(key);
    sizes.delete(key);
  }

  function evict() {
    while (store.size > maxEntries || totalBytes > maxBytes) {
      const oldest = store.keys().next().value;
      if (oldest === undefined) break;
      drop(oldest);
    }
  }

  return {
    get size() {
      return store.size;
    },
    has(key) {
      return store.has(key);
    },
    keys() {
      return store.keys();
    },
    get(key) {
      if (!store.has(key)) return undefined;
      const value = store.get(key);
      const size = sizes.get(key) || 0;
      store.delete(key);
      sizes.delete(key);
      store.set(key, value);
      sizes.set(key, size);
      return value;
    },
    set(key, value) {
      const normalized = normalizeGenerationCache(value);
      if (!normalized) return this;
      const bytes = estimateCacheBytes(normalized);
      if (!Number.isFinite(bytes) || bytes > maxBytes) return this;
      drop(key);
      store.set(key, normalized);
      sizes.set(key, bytes);
      totalBytes += bytes;
      evict();
      return this;
    },
    delete(key) {
      const existed = store.has(key);
      drop(key);
      return existed;
    },
    deleteForTab(tabId) {
      for (const key of cacheKeysForTab(store.keys(), tabId)) drop(key);
    },
    clear() {
      store.clear();
      sizes.clear();
      totalBytes = 0;
    }
  };
}
