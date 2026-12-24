/**
 * Per-page “preview on page” preference keys and retention helpers.
 */

export const PREVIEW_PREF_PREFIX = "prism.previewOnPage.";
export const PREVIEW_PREF_MAX_ENTRIES = 80;
export const PREVIEW_PREF_TTL_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * @param {unknown} tabOrUrl
 * @returns {string | null}
 */
export function makePreviewStorageKey(tabOrUrl) {
  const url = typeof tabOrUrl === "string" ? tabOrUrl : tabOrUrl?.url;
  if (!url || typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return `${PREVIEW_PREF_PREFIX}${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
}

/**
 * @param {Record<string, unknown>} stored
 * @param {{ now?: number, maxEntries?: number, ttlMs?: number }} [options]
 * @returns {string[]} keys that should be removed
 */
export function previewPrefKeysToPrune(stored, options = {}) {
  const now = options.now ?? Date.now();
  const maxEntries = options.maxEntries ?? PREVIEW_PREF_MAX_ENTRIES;
  const ttlMs = options.ttlMs ?? PREVIEW_PREF_TTL_MS;
  const entries = [];

  for (const [key, value] of Object.entries(stored || {})) {
    if (!key.startsWith(PREVIEW_PREF_PREFIX)) continue;
    const updatedAt = Number(value && typeof value === "object" ? value.updatedAt : 0) || 0;
    if (!updatedAt || now - updatedAt > ttlMs) {
      entries.push({ key, updatedAt: 0, stale: true });
      continue;
    }
    entries.push({ key, updatedAt, stale: false });
  }

  const remove = entries.filter((entry) => entry.stale).map((entry) => entry.key);
  const live = entries
    .filter((entry) => !entry.stale)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  for (const extra of live.slice(maxEntries)) remove.push(extra.key);
  return remove;
}
