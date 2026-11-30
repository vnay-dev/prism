import test from "node:test";
import assert from "node:assert/strict";
import {
  ANALYTICS_EVENTS,
  GA4_COLLECT_URL,
  buildCollectUrl,
  bulkDownloadAnalyticsEvent,
  extractionErrorCategory,
  isValidMeasurementId,
  readExtensionVersion,
  resolveClientId,
  resolveSession,
  sanitizeEventParams,
  trackEvent
} from "../src/core/analytics.js";

test("measurement ID validation accepts only GA4 form", () => {
  assert.equal(isValidMeasurementId("G-ABC123"), true);
  assert.equal(isValidMeasurementId("g-abc123"), true);
  assert.equal(isValidMeasurementId(""), false);
  assert.equal(isValidMeasurementId("UA-123"), false);
  assert.equal(isValidMeasurementId("G-"), false);
  assert.equal(isValidMeasurementId(null), false);
});

test("sanitizeEventParams keeps allowlisted fields only", () => {
  const cleaned = sanitizeEventParams({
    mode: "colors",
    color_count: 8,
    duration_ms: 120.6,
    enabled: true,
    error_category: "timeout",
    tab_name: "fonts",
    color_format: "hex",
    asset_type: "image",
    extension_version: "0.8.3",
    view_mode: "css",
    download_outcome: "partial",
    url: "https://example.com/secret",
    page_title: "Acme",
    filename: "logo.png",
    href: "https://evil.test",
    mystery: "nope"
  });

  assert.deepEqual(cleaned, {
    mode: "colors",
    color_count: 8,
    duration_ms: 121,
    enabled: true,
    error_category: "timeout",
    tab_name: "fonts",
    color_format: "hex",
    asset_type: "image",
    extension_version: "0.8.3",
    view_mode: "css",
    download_outcome: "partial"
  });
});

test("sanitizeEventParams strips URL-like string values", () => {
  const cleaned = sanitizeEventParams({
    mode: "https://example.com",
    tab_name: "chrome-extension://abc/popup",
    color_format: "hex"
  });
  assert.deepEqual(cleaned, { color_format: "hex" });
});

test("extractionErrorCategory maps known contexts", () => {
  assert.equal(extractionErrorCategory({ noTab: true }), "no_tab");
  assert.equal(extractionErrorCategory({ unsupportedPage: true }), "unsupported_page");
  assert.equal(extractionErrorCategory({ injectionFailed: true }), "injection_failed");
  assert.equal(extractionErrorCategory({ timedOut: true }), "timeout");
  assert.equal(extractionErrorCategory({ noPalette: true }), "no_palette");
  assert.equal(extractionErrorCategory({ noFonts: true }), "no_fonts");
  assert.equal(extractionErrorCategory({ noImages: true }), "no_images");
  assert.equal(extractionErrorCategory({ noIcons: true }), "no_icons");
  assert.equal(
    extractionErrorCategory({}, new Error("Script injection timed out")),
    "timeout"
  );
  assert.equal(extractionErrorCategory({}, new Error("boom")), "unknown");
});

test("buildCollectUrl encodes event and ep/epn params without host page URLs", () => {
  const url = buildCollectUrl({
    measurementId: "G-TEST123",
    clientId: "1.2",
    sessionId: "99",
    sessionCount: 2,
    eventName: ANALYTICS_EVENTS.COLOR_COPIED,
    params: {
      mode: "colors",
      color_format: "hex",
      color_count: 1,
      enabled: false,
      extension_version: "0.8.3"
    },
    extensionId: "extid"
  });

  assert.ok(url.startsWith(`${GA4_COLLECT_URL}?`));
  const query = new URL(url).searchParams;
  assert.equal(query.get("v"), "2");
  assert.equal(query.get("tid"), "G-TEST123");
  assert.equal(query.get("cid"), "1.2");
  assert.equal(query.get("sid"), "99");
  assert.equal(query.get("sct"), "2");
  assert.equal(query.get("en"), "color_copied");
  assert.equal(query.get("ep.mode"), "colors");
  assert.equal(query.get("ep.color_format"), "hex");
  assert.equal(query.get("epn.color_count"), "1");
  assert.equal(query.get("ep.enabled"), "0");
  assert.equal(query.get("dl"), "chrome-extension://extid/popup");
  assert.equal(query.get("dt"), "Prism");
  assert.equal(query.get("dr"), "");
  assert.equal(query.has("ep.url"), false);
});

test("trackEvent no-ops when measurement ID is missing", async () => {
  let called = 0;
  const ok = await trackEvent(
    ANALYTICS_EVENTS.EXTENSION_OPENED,
    { mode: "colors" },
    {
      measurementId: "",
      fetchImpl: async () => {
        called += 1;
      }
    }
  );
  assert.equal(ok, false);
  assert.equal(called, 0);
});

test("trackEvent sends sanitized payload and ignores fetch failures", async () => {
  const calls = [];
  const memory = new Map();
  const storage = {
    async get(keys) {
      if (typeof keys === "string") return { [keys]: memory.get(keys) };
      const out = {};
      for (const key of keys) out[key] = memory.get(key);
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) memory.set(k, v);
    }
  };

  const ok = await trackEvent(
    ANALYTICS_EVENTS.EXTRACTION_COMPLETED,
    {
      mode: "colors",
      color_count: 8,
      duration_ms: 42,
      url: "https://should-not-appear.example",
      filename: "x.png"
    },
    {
      measurementId: "G-TEST123",
      storage,
      extensionId: "testid",
      getManifest: () => ({ version: "9.9.9" }),
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        throw new Error("network down");
      }
    }
  );

  // Attempted send counts as true before/despite thrown fetch — implementation catches.
  assert.equal(ok, false);
  assert.equal(calls.length, 1);
  const query = new URL(calls[0].url).searchParams;
  assert.equal(query.get("en"), "extraction_completed");
  assert.equal(query.get("ep.mode"), "colors");
  assert.equal(query.get("epn.color_count"), "8");
  assert.equal(query.get("epn.duration_ms"), "42");
  assert.equal(query.get("ep.extension_version"), "9.9.9");
  assert.equal(query.has("ep.url"), false);
  assert.equal(query.has("ep.filename"), false);
  assert.equal(calls[0].init.mode, "no-cors");
  assert.equal(calls[0].init.credentials, "omit");
});

test("trackEvent returns true when fetch resolves", async () => {
  const ok = await trackEvent(
    ANALYTICS_EVENTS.FEATURE_TAB_OPENED,
    { mode: "fonts", tab_name: "fonts" },
    {
      measurementId: "G-TEST123",
      extensionId: "testid",
      getManifest: () => ({ version: "1.0.0" }),
      fetchImpl: async () => undefined
    }
  );
  assert.equal(ok, true);
});

test("resolveClientId persists a stable id", async () => {
  const memory = new Map();
  const storage = {
    async get(key) {
      return { [key]: memory.get(key) };
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) memory.set(k, v);
    }
  };
  const first = await resolveClientId({ storage });
  const second = await resolveClientId({ storage });
  assert.equal(first, second);
  assert.ok(typeof first === "string" && first.length > 0);
});

test("resolveSession reuses id inside TTL and bumps count afterward", async () => {
  const memory = new Map();
  const storage = {
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const key of list) out[key] = memory.get(key);
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) memory.set(k, v);
    }
  };

  const first = await resolveSession({ storage, now: () => 1_000_000 });
  const second = await resolveSession({ storage, now: () => 1_000_000 + 60_000 });
  assert.equal(first.sessionId, second.sessionId);
  assert.equal(second.sessionCount, first.sessionCount);

  const third = await resolveSession({
    storage,
    now: () => 1_000_000 + 31 * 60 * 1000
  });
  assert.notEqual(third.sessionId, first.sessionId);
  assert.equal(third.sessionCount, first.sessionCount + 1);
});

test("readExtensionVersion falls back safely", () => {
  assert.equal(readExtensionVersion(() => ({ version: "0.8.3" })), "0.8.3");
  assert.equal(readExtensionVersion(() => {
    throw new Error("no manifest");
  }), "unknown");
  assert.equal(readExtensionVersion(() => ({})), "unknown");
});

test("required analytics event names stay stable", () => {
  assert.deepEqual(
    Object.values(ANALYTICS_EVENTS).sort(),
    [
      "asset_download_failed",
      "asset_downloaded",
      "asset_previewed",
      "color_copied",
      "colors_shuffled",
      "extension_opened",
      "extraction_completed",
      "extraction_failed",
      "extraction_started",
      "feature_tab_opened",
      "font_highlighted",
      "icons_viewed",
      "images_viewed",
      "live_changes_toggled",
      "palette_css_copied",
      "palette_svg_copied",
      "palette_view_switched",
      "tab_reload_clicked"
    ].sort()
  );
  assert.equal(ANALYTICS_EVENTS.FIGMA_COPY_CLICKED, undefined);
});

test("bulkDownloadAnalyticsEvent emits one outcome per batch", () => {
  assert.deepEqual(
    bulkDownloadAnalyticsEvent({
      ok: true,
      failed: 0,
      total: 3,
      mode: "images",
      asset_type: "image"
    }),
    {
      eventName: "asset_downloaded",
      params: {
        mode: "images",
        asset_type: "image",
        download_outcome: "success"
      }
    }
  );

  assert.deepEqual(
    bulkDownloadAnalyticsEvent({
      ok: false,
      failed: 3,
      total: 3,
      mode: "icons",
      asset_type: "icon"
    }),
    {
      eventName: "asset_download_failed",
      params: {
        mode: "icons",
        asset_type: "icon",
        download_outcome: "failed"
      }
    }
  );

  const partial = bulkDownloadAnalyticsEvent({
    ok: true,
    failed: 1,
    total: 4,
    mode: "images",
    asset_type: "image"
  });
  assert.equal(partial.eventName, "asset_download_failed");
  assert.equal(partial.params.download_outcome, "partial");
  assert.equal(partial.params.mode, "images");
});

test("buildCollectUrl accepts view_mode and download_outcome", () => {
  const url = buildCollectUrl({
    measurementId: "G-TEST123",
    clientId: "1.2",
    sessionId: "99",
    eventName: ANALYTICS_EVENTS.PALETTE_VIEW_SWITCHED,
    params: sanitizeEventParams({
      mode: "colors",
      view_mode: "palette",
      download_outcome: "success"
    }),
    extensionId: "extid"
  });
  const query = new URL(url).searchParams;
  assert.equal(query.get("en"), "palette_view_switched");
  assert.equal(query.get("ep.view_mode"), "palette");
  assert.equal(query.get("ep.download_outcome"), "success");
});
