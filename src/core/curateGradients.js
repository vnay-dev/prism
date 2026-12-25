/**
 * Curate CSS gradients collected during the page color scan.
 * Gradients are shown as their own category beside Background / Text / Accent.
 */

import { parseCssGradient } from "./paintGradient.js";

const MAX_GRADIENTS = 6;
const MIN_AREA = 6000;
/** Drop near-solid “gradients” (one opaque stop, or all stops the same). */
const MIN_DISTINCT_STOPS = 2;

const GRADIENT_KIND_RE =
  /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i;

/**
 * Split a CSS background-image value into top-level layers
 * (commas outside parentheses).
 */
export function splitBackgroundImageLayers(value) {
  if (!value || typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "none") return [];

  const layers = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      const part = trimmed.slice(start, i).trim();
      if (part) layers.push(part);
      start = i + 1;
    }
  }
  const last = trimmed.slice(start).trim();
  if (last) layers.push(last);
  return layers;
}

export function isGradientLayer(css) {
  if (!css || typeof css !== "string") return false;
  const value = css.trim();
  if (!GRADIENT_KIND_RE.test(value)) return false;
  if (/^url\(/i.test(value)) return false;
  return true;
}

export function gradientKind(css) {
  const match = String(css || "").trim().match(
    /^(repeating-)?(linear|radial|conic)-gradient/i
  );
  if (!match) return "gradient";
  const repeating = match[1] ? "repeating-" : "";
  return `${repeating}${match[2].toLowerCase()}`;
}

export function normalizeGradientCss(css) {
  return String(css || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Pull color stop tokens in source order for previews / fallback export.
 */
export function extractGradientStops(css) {
  const parsed = parseCssGradient(css);
  if (parsed?.stops?.length) {
    return parsed.stops.map((stop) => stop.color);
  }
  return [];
}

export function isTransparentCssColor(color) {
  const value = String(color || "").trim().toLowerCase();
  if (!value || value === "transparent") return true;
  const hex = value.match(/^#([0-9a-f]{4}|[0-9a-f]{8})$/i);
  if (hex) {
    const a = hex[1].length === 4 ? hex[1][3] : hex[1].slice(6, 8);
    return a === "0" || a === "00";
  }
  const fn = value.match(/^(rgba?|hsla?)\(\s*([\s\S]*)\)$/i);
  if (!fn) return false;
  const inner = fn[2];
  const slash = inner.match(/\/\s*([0-9.]+%?)\s*$/);
  if (slash) {
    const raw = slash[1];
    const n = raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw);
    return Number.isFinite(n) && n === 0;
  }
  if (/^rgba|^hsla/i.test(fn[1]) ) {
    const parts = inner.split(",");
    if (parts.length >= 4) {
      const n = Number(String(parts[3]).trim());
      return Number.isFinite(n) && n === 0;
    }
  }
  return false;
}

function uniqueOpaqueColors(stops) {
  const colors = [];
  const seen = new Set();
  for (const stop of stops || []) {
    const color = stop?.color;
    if (!color || isTransparentCssColor(color)) continue;
    const key = String(color).trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    colors.push(color);
  }
  return colors;
}

/** Minimum blend width (fraction of the line) between two different colors. */
const MIN_BLEND = 0.15;

/** True when two different colors meet over a very short distance (reads as a hard split). */
function hasHardAdjacentCuts(stops) {
  const opaque = (stops || []).filter((s) => s?.color && !isTransparentCssColor(s.color));
  for (let i = 1; i < opaque.length; i += 1) {
    const prev = opaque[i - 1];
    const next = opaque[i];
    if (String(prev.color).trim().toLowerCase() === String(next.color).trim().toLowerCase()) {
      continue;
    }
    const a = prev.offset;
    const b = next.offset;
    if (a != null && b != null && Math.abs(b - a) < MIN_BLEND) return true;
  }
  return false;
}

/** Rebuild the gradient with explicit, monotonic percentage stops. */
function buildNormalizedStops(parsed) {
  const prefix = parsed.repeating ? "repeating-" : "";
  let last = 0;
  const stops = parsed.stops.map((stop) => {
    const offset = Math.max(last, Math.min(1, Number(stop.offset) || 0));
    last = offset;
    return `${stop.color} ${Math.round(offset * 1000) / 10}%`;
  });
  const list = stops.join(", ");
  if (parsed.type === "radial") return `${prefix}radial-gradient(${list})`;
  if (parsed.type === "conic") return `${prefix}conic-gradient(from ${parsed.angle}deg, ${list})`;
  return `${prefix}linear-gradient(${parsed.angle}deg, ${list})`;
}

function buildEvenStops(colors, type, repeating, angle) {
  const prefix = repeating ? "repeating-" : "";
  const stops = colors.map((color, i) => {
    const pct = colors.length === 1 ? 0 : (i / (colors.length - 1)) * 100;
    return `${color} ${pct}%`;
  });
  if (type === "radial") return `${prefix}radial-gradient(${stops.join(", ")})`;
  if (type === "conic") return `${prefix}conic-gradient(from ${angle}deg, ${stops.join(", ")})`;
  return `${prefix}linear-gradient(${angle}deg, ${stops.join(", ")})`;
}

/**
 * Tile-only preview. Copy still uses the source CSS.
 * Overlay/hard-stop CSS is shown as a fade; real multi-color gradients stay as-is.
 */
export function previewGradientCss(css) {
  const source = String(css || "").trim();
  const parsed = parseCssGradient(source);
  if (!parsed?.stops?.length) return source;

  const opaque = uniqueOpaqueColors(parsed.stops);
  const hasTransparent = parsed.stops.some((stop) => isTransparentCssColor(stop.color));
  const repeating = parsed.repeating;

  if (opaque.length >= 2) {
    if (hasHardAdjacentCuts(parsed.stops)) {
      return buildEvenStops(opaque, parsed.type, repeating, parsed.angle);
    }
    return buildNormalizedStops(parsed);
  }

  if (opaque.length === 1 && hasTransparent) {
    const color = opaque[0];
    const prefix = repeating ? "repeating-" : "";
    if (parsed.type === "radial") {
      return `${prefix}radial-gradient(${color} 0%, transparent 100%)`;
    }
    if (parsed.type === "conic") {
      return `${prefix}conic-gradient(from ${parsed.angle}deg, ${color} 0%, transparent 100%)`;
    }
    return `${prefix}linear-gradient(${parsed.angle}deg, ${color} 0%, transparent 100%)`;
  }

  return source;
}

function isNearWhiteCssColor(color) {
  const value = String(color || "").trim().toLowerCase();
  if (value === "white") return true;
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return r > 245 && g > 245 && b > 245;
  }
  const rgb = value.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
  if (rgb) {
    return Number(rgb[1]) > 245 && Number(rgb[2]) > 245 && Number(rgb[3]) > 245;
  }
  return false;
}

/** Reject picker/page CSS that is not a single gradient function. */
export function isSafeGradientCss(css) {
  if (typeof css !== "string") return false;
  const value = css.trim();
  if (!value || value.length > 2000) return false;
  if (/url\s*\(/i.test(value) || /expression\s*\(/i.test(value) || /[;{}]/.test(value)) {
    return false;
  }
  return Boolean(parseCssGradient(value)?.stops?.length);
}

/** Hide overlay tiles that would paint as an empty white bar. */
export function shouldShowGradientTile(css) {
  const parsed = parseCssGradient(String(css || "").trim());
  if (!parsed?.stops?.length) return Boolean(String(css || "").trim());
  const opaque = uniqueOpaqueColors(parsed.stops);
  if (!opaque.length) return false;
  if (opaque.every(isNearWhiteCssColor)) return false;
  return true;
}

function distinctStopCount(stops) {
  const opaque = (stops || []).filter((s) => !/^transparent$/i.test(s));
  const keys = new Set(opaque.map((s) => s.toLowerCase()));
  return keys.size;
}

function scoreGradient(entry) {
  const area = Number(entry.area) || 0;
  const importance = Number(entry.importance) || 1;
  const stopBonus = Math.min(4, distinctStopCount(entry.stops)) * 0.15;
  return area * Math.max(0.25, importance) * (1 + stopBonus);
}

/**
 * @param {{ css: string, area?: number, importance?: number }[]} samples
 * @returns {{ id: string, css: string, kind: string, stops: string[], area: number }[]}
 */
export function curateGradients(samples, { limit = MAX_GRADIENTS } = {}) {
  const list = Array.isArray(samples) ? samples : [];
  const merged = new Map();

  for (const sample of list) {
    const layers = splitBackgroundImageLayers(sample?.css || sample?.backgroundImage || "");
    const candidates = layers.length
      ? layers
      : sample?.css
        ? [sample.css]
        : [];

    for (const layer of candidates) {
      if (!isGradientLayer(layer)) continue;
      const css = layer.trim();
      const key = normalizeGradientCss(css);
      if (!key) continue;

      const stops = extractGradientStops(css);
      if (distinctStopCount(stops) < MIN_DISTINCT_STOPS) continue;

      const area = Number(sample.area) || 0;
      const importance = Number(sample.importance) || 1;
      const existing = merged.get(key);
      if (existing) {
        existing.area += area;
        existing.importance = Math.max(existing.importance, importance);
        continue;
      }
      merged.set(key, {
        css,
        kind: gradientKind(css),
        stops,
        area,
        importance
      });
    }
  }

  const ranked = [...merged.values()]
    .filter((entry) => entry.area >= MIN_AREA || entry.importance >= 40)
    .sort((a, b) => scoreGradient(b) - scoreGradient(a) || b.area - a.area)
    .slice(0, Math.max(0, limit));

  return ranked.map((entry, index) => ({
    id: `grad-${index + 1}`,
    css: entry.css,
    kind: entry.kind,
    stops: entry.stops,
    area: Math.round(entry.area)
  }));
}
