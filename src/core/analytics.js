/**
 * GA4 analytics for Prism (client-side /g/collect — no gtag.js, no API secret).
 *
 * Delivery uses the same browser collect endpoint gtag uses, with only the
 * public Measurement ID. Failures are swallowed so UI never depends on GA.
 */

import { GA4_MEASUREMENT_ID } from "./analyticsConfig.js";

export const GA4_COLLECT_URL = "https://www.google-analytics.com/g/collect";

export const ANALYTICS_EVENTS = Object.freeze({
  EXTENSION_OPENED: "extension_opened",
  EXTRACTION_STARTED: "extraction_started",
  EXTRACTION_COMPLETED: "extraction_completed",
  EXTRACTION_FAILED: "extraction_failed",
  FEATURE_TAB_OPENED: "feature_tab_opened",
  COLOR_COPIED: "color_copied",
  COLORS_SHUFFLED: "colors_shuffled",
  /** Full palette SVG clipboard copy (Figma-oriented). Replaces former figma_copy_clicked. */
  PALETTE_SVG_COPIED: "palette_svg_copied",
  PALETTE_CSS_COPIED: "palette_css_copied",
  PALETTE_VIEW_SWITCHED: "palette_view_switched",
  LIVE_CHANGES_TOGGLED: "live_changes_toggled",
  TAB_RELOAD_CLICKED: "tab_reload_clicked",
  FONT_HIGHLIGHTED: "font_highlighted",
  IMAGES_VIEWED: "images_viewed",
  ICONS_VIEWED: "icons_viewed",
  ASSET_PREVIEWED: "asset_previewed",
  ASSET_DOWNLOADED: "asset_downloaded",
  ASSET_DOWNLOAD_FAILED: "asset_download_failed"
});

/** Predefined extraction failure categories (no free-text errors). */
export const EXTRACTION_ERROR_CATEGORIES = Object.freeze([
  "no_tab",
  "unsupported_page",
  "injection_failed",
  "timeout",
  "no_palette",
  "no_fonts",
  "no_images",
  "no_icons",
  "unknown"
]);

const ALLOWED_STRING_PARAMS = Object.freeze([
  "mode",
  "error_category",
  "tab_name",
  "color_format",
  "asset_type",
  "extension_version",
  "view_mode",
  "download_outcome"
]);

const ALLOWED_NUMBER_PARAMS = Object.freeze(["color_count", "duration_ms"]);

const ALLOWED_BOOL_PARAMS = Object.freeze(["enabled"]);

/**
 * Decide which single bulk-download analytics event to emit.
 * Partial batches emit one event (download_outcome: "partial"), never both
 * success and failure for the same operation.
 *
 * @param {{
 *   ok?: boolean,
 *   failed?: number,
 *   total?: number,
 *   mode?: string,
 *   asset_type?: string
 * }} result
 * @returns {{ eventName: string, params: Record<string, string> } | null}
 */
export function bulkDownloadAnalyticsEvent(result = {}) {
  const failed = Math.max(0, Number(result.failed) || 0);
  const total = Math.max(0, Number(result.total) || 0);
  const mode = typeof result.mode === "string" ? result.mode : undefined;
  const assetType = typeof result.asset_type === "string" ? result.asset_type : undefined;
  const base = {};
  if (mode) base.mode = mode;
  if (assetType) base.asset_type = assetType;

  if (!result.ok) {
    return {
      eventName: ANALYTICS_EVENTS.ASSET_DOWNLOAD_FAILED,
      params: { ...base, download_outcome: "failed" }
    };
  }

  if (total > 0 && failed >= total) {
    return {
      eventName: ANALYTICS_EVENTS.ASSET_DOWNLOAD_FAILED,
      params: { ...base, download_outcome: "failed" }
    };
  }

  if (failed > 0) {
    return {
      eventName: ANALYTICS_EVENTS.ASSET_DOWNLOAD_FAILED,
      params: { ...base, download_outcome: "partial" }
    };
  }

  return {
    eventName: ANALYTICS_EVENTS.ASSET_DOWNLOADED,
    params: { ...base, download_outcome: "success" }
  };
}

const CLIENT_ID_STORAGE_KEY = "prism.analytics.clientId";
const SESSION_ID_STORAGE_KEY = "prism.analytics.sessionId";
const SESSION_COUNT_STORAGE_KEY = "prism.analytics.sessionCount";
const SESSION_TTL_MS = 30 * 60 * 1000;

const BLOCKED_PARAM_PATTERN =
  /^(url|uri|href|title|filename|path|host|hostname|origin|referr?er|page|location|query|search|user|email|name|ip)$/i;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidMeasurementId(value) {
  return typeof value === "string" && /^G-[A-Z0-9]+$/i.test(value.trim());
}

/**
 * Map extraction failure context to a stable category.
 * @param {Record<string, unknown>} [context]
 * @param {unknown} [error]
 * @returns {string}
 */
export function extractionErrorCategory(context = {}, error = null) {
  if (context.noTab) return "no_tab";
  if (context.unsupportedPage) return "unsupported_page";
  if (context.injectionFailed) return "injection_failed";
  if (context.timedOut) return "timeout";
  if (context.noPalette) return "no_palette";
  if (context.noFonts) return "no_fonts";
  if (context.noImages) return "no_images";
  if (context.noIcons) return "no_icons";

  const raw = String(error?.message ?? error ?? "").toLowerCase();
  if (raw.includes("timed out") || raw.includes("timeout")) return "timeout";
  if (
    raw.includes("cannot access") ||
    raw.includes("cannot be scripted") ||
    raw.includes("injection") ||
    raw.includes("scripting") ||
    raw.includes("receiving end does not exist")
  ) {
    return "injection_failed";
  }
  return "unknown";
}

/**
 * Drop anything that looks like a URL, absolute path, or blocked key.
 * @param {Record<string, unknown>} [params]
 * @returns {Record<string, string | number | boolean>}
 */
export function sanitizeEventParams(params = {}) {
  const out = {};
  if (!params || typeof params !== "object") return out;

  for (const [key, value] of Object.entries(params)) {
    if (!key || BLOCKED_PARAM_PATTERN.test(key)) continue;
    if (ALLOWED_STRING_PARAMS.includes(key)) {
      if (typeof value !== "string") continue;
      const trimmed = value.trim();
      if (!trimmed || looksLikeUrlOrPath(trimmed)) continue;
      if (trimmed.length > 64) continue;
      out[key] = trimmed;
      continue;
    }
    if (ALLOWED_NUMBER_PARAMS.includes(key)) {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n) || n < 0) continue;
      out[key] = Math.round(n);
      continue;
    }
    if (ALLOWED_BOOL_PARAMS.includes(key)) {
      if (typeof value === "boolean") out[key] = value;
      continue;
    }
  }
  return out;
}

function looksLikeUrlOrPath(value) {
  if (/^https?:\/\//i.test(value)) return true;
  if (/^chrome(-extension)?:\/\//i.test(value)) return true;
  if (/^[a-z]+:\/\//i.test(value)) return true;
  if (value.includes("/") && value.includes(".")) return true;
  return false;
}

/**
 * Build the /g/collect query URL for one event.
 * @param {{
 *   measurementId: string,
 *   clientId: string,
 *   sessionId: string,
 *   sessionCount?: number,
 *   eventName: string,
 *   params?: Record<string, string | number | boolean>,
 *   extensionId?: string
 * }} input
 * @returns {string}
 */
export function buildCollectUrl(input) {
  const {
    measurementId,
    clientId,
    sessionId,
    sessionCount = 1,
    eventName,
    params = {},
    extensionId = "prism"
  } = input;

  const query = new URLSearchParams();
  query.set("v", "2");
  query.set("tid", measurementId);
  query.set("cid", clientId);
  query.set("sid", String(sessionId));
  query.set("sct", String(sessionCount));
  query.set("_s", "1");
  query.set("en", eventName);
  // Synthetic document location — extension UI only, never the host page URL.
  query.set("dl", `chrome-extension://${extensionId}/popup`);
  query.set("dr", "");
  query.set("dt", "Prism");

  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "number") {
      query.set(`epn.${key}`, String(value));
    } else if (typeof value === "boolean") {
      query.set(`ep.${key}`, value ? "1" : "0");
    } else {
      query.set(`ep.${key}`, String(value));
    }
  }

  return `${GA4_COLLECT_URL}?${query.toString()}`;
}

function gaClientId() {
  // GA-style client id: random.timestamp
  const rand = Math.floor(Math.random() * 1e9);
  return `${rand}.${Math.floor(Date.now() / 1000)}`;
}

/**
 * @param {{
 *   storage?: { get: Function, set: Function },
 *   now?: () => number
 * }} [deps]
 */
export async function resolveClientId(deps = {}) {
  const storage = deps.storage;
  if (!storage?.get || !storage?.set) return gaClientId();
  try {
    const data = await storage.get(CLIENT_ID_STORAGE_KEY);
    const existing = data?.[CLIENT_ID_STORAGE_KEY];
    if (typeof existing === "string" && existing.trim()) return existing.trim();
    const created = gaClientId();
    await storage.set({ [CLIENT_ID_STORAGE_KEY]: created });
    return created;
  } catch {
    return gaClientId();
  }
}

/**
 * @param {{
 *   storage?: { get: Function, set: Function },
 *   now?: () => number
 * }} [deps]
 */
export async function resolveSession(deps = {}) {
  const storage = deps.storage;
  const now = typeof deps.now === "function" ? deps.now() : Date.now();
  if (!storage?.get || !storage?.set) {
    return { sessionId: String(Math.floor(now / 1000)), sessionCount: 1 };
  }
  try {
    const data = await storage.get([
      SESSION_ID_STORAGE_KEY,
      SESSION_COUNT_STORAGE_KEY,
      "prism.analytics.sessionUpdatedAt"
    ]);
    const prevId = data?.[SESSION_ID_STORAGE_KEY];
    const updatedAt = Number(data?.["prism.analytics.sessionUpdatedAt"]) || 0;
    const prevCount = Number(data?.[SESSION_COUNT_STORAGE_KEY]) || 0;
    const stillActive = prevId && updatedAt && now - updatedAt < SESSION_TTL_MS;
    const sessionId = stillActive ? String(prevId) : String(Math.floor(now / 1000));
    const sessionCount = stillActive ? Math.max(1, prevCount) : Math.max(1, prevCount + 1);
    await storage.set({
      [SESSION_ID_STORAGE_KEY]: sessionId,
      [SESSION_COUNT_STORAGE_KEY]: sessionCount,
      "prism.analytics.sessionUpdatedAt": now
    });
    return { sessionId, sessionCount };
  } catch {
    return { sessionId: String(Math.floor(now / 1000)), sessionCount: 1 };
  }
}

export function readExtensionVersion(getManifest) {
  try {
    const manifest = typeof getManifest === "function" ? getManifest() : null;
    const version = manifest?.version;
    return typeof version === "string" && version.trim() ? version.trim() : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Core send path — injectable for tests.
 * @param {string} eventName
 * @param {Record<string, unknown>} [params]
 * @param {{
 *   measurementId?: string,
 *   fetchImpl?: typeof fetch,
 *   storage?: { get: Function, set: Function },
 *   getManifest?: () => { version?: string },
 *   extensionId?: string,
 *   now?: () => number
 * }} [deps]
 * @returns {Promise<boolean>} true when a request was attempted
 */
export async function trackEvent(eventName, params = {}, deps = {}) {
  try {
    if (typeof eventName !== "string" || !eventName.trim()) return false;
    const measurementId = (deps.measurementId ?? GA4_MEASUREMENT_ID).trim();
    if (!isValidMeasurementId(measurementId)) return false;

    const sanitized = sanitizeEventParams(params);
    const version =
      sanitized.extension_version ||
      readExtensionVersion(
        deps.getManifest ||
          (() => {
            try {
              return chrome?.runtime?.getManifest?.();
            } catch {
              return null;
            }
          })
      );
    sanitized.extension_version = version;

    const storage =
      deps.storage ||
      (typeof chrome !== "undefined" && chrome?.storage?.local
        ? {
            get: (keys) => chrome.storage.local.get(keys),
            set: (obj) => chrome.storage.local.set(obj)
          }
        : null);

    const clientId = await resolveClientId({ storage });
    const { sessionId, sessionCount } = await resolveSession({
      storage,
      now: deps.now
    });

    let extensionId = deps.extensionId || "prism";
    try {
      if (!deps.extensionId && typeof chrome !== "undefined" && chrome?.runtime?.id) {
        extensionId = chrome.runtime.id;
      }
    } catch {
      /* ignore */
    }

    const url = buildCollectUrl({
      measurementId,
      clientId,
      sessionId,
      sessionCount,
      eventName: eventName.trim(),
      params: sanitized,
      extensionId
    });

    const fetchImpl = deps.fetchImpl || globalThis.fetch;
    if (typeof fetchImpl !== "function") return false;

    // Fire-and-forget; opaque response is fine.
    await fetchImpl(url, {
      method: "POST",
      mode: "no-cors",
      keepalive: true,
      credentials: "omit",
      cache: "no-store"
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Non-blocking wrapper for UI call sites.
 * @param {string} eventName
 * @param {Record<string, unknown>} [params]
 */
export function track(eventName, params) {
  try {
    const pending = trackEvent(eventName, params);
    if (pending && typeof pending.catch === "function") {
      pending.catch(() => {});
    }
  } catch {
    /* never interrupt the UI */
  }
}
