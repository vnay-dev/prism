/**
 * Shared restricted-page URL rules for the service worker and popup.
 * Classic content scripts cannot import this module.
 */

export const RESTRICTED_URL_PREFIXES = Object.freeze([
  "chrome://",
  "chrome-extension://",
  "chrome-untrusted://",
  "chrome-search://",
  "edge://",
  "about:",
  "devtools://",
  "view-source:",
  "file:",
  "data:",
  "blob:"
]);

/**
 * @param {unknown} url
 * @returns {boolean}
 */
export function isUnsupportedPageUrl(url) {
  if (!url || typeof url !== "string") return true;
  const normalized = url.trim().toLowerCase();
  if (!normalized || normalized === "about:blank") return true;
  return RESTRICTED_URL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
