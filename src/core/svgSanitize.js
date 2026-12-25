/**
 * Passive SVG sanitizer for extracted / copied / downloaded icon markup.
 * String-based so Node tests and the popup can share it without a DOM.
 */

const BLOCKED_PAIR_RE =
  /<\s*(script|foreignObject|iframe|object|embed|frame|frameset)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const BLOCKED_TAG_RE =
  /<\s*\/?\s*(script|foreignObject|iframe|object|embed|frame|frameset|link|meta|base)\b[^>]*\/?\s*>/gi;
const EVENT_ATTR_RE = /\s+on[a-zA-Z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/g;
const DANGEROUS_URL_ATTR_RE =
  /\s+((?:xlink:)?href|src|poster)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[\s\S]*?\2/gi;
const DANGEROUS_STYLE_RE =
  /\s+style\s*=\s*(["'])[\s\S]*?(?:javascript:|vbscript:|expression\s*\(|@import)[\s\S]*?\1/gi;

/**
 * Decode a local SVG fragment id without throwing on malformed `%` sequences.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function safeDecodeFragmentId(raw) {
  const text = String(raw || "");
  if (!text) return "";
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/**
 * Strip active content from SVG markup. Returns empty string when nothing
 * usable remains.
 * @param {unknown} markup
 * @returns {string}
 */
export function sanitizeSvgMarkup(markup) {
  let text = String(markup || "");
  if (!text.trim()) return "";

  text = text.replace(/<\?xml[\s\S]*?\?>/gi, "");
  text = text.replace(/<!DOCTYPE[\s\S]*?>/gi, "");
  text = text.replace(/<!--[\s\S]*?-->/g, "");

  let previous = "";
  while (previous !== text) {
    previous = text;
    text = text.replace(BLOCKED_PAIR_RE, "");
  }
  text = text.replace(BLOCKED_TAG_RE, "");
  text = text.replace(EVENT_ATTR_RE, "");
  text = text.replace(DANGEROUS_URL_ATTR_RE, "");
  text = text.replace(DANGEROUS_STYLE_RE, "");
  text = text.replace(/\s+xml:base\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  return text.trim();
}
