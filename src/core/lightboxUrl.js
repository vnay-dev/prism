/**
 * Allowlist for lightbox image URLs. Content scripts inline the same checks.
 */

export const LIGHTBOX_ALLOWED_PROTOCOLS = Object.freeze(["http:", "https:", "data:", "blob:"]);

/**
 * @param {unknown} raw
 * @returns {string | null}
 */
export function normalizeLightboxUrl(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw);
    if (!LIGHTBOX_ALLOWED_PROTOCOLS.includes(parsed.protocol)) return null;
    return parsed.href;
  } catch {
    return null;
  }
}
