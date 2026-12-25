import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  cacheKeysForTab,
  createBoundedGenerationCache,
  normalizeGenerationCache
} from "../src/core/generationCache.js";
import { isUnsupportedPageUrl, RESTRICTED_URL_PREFIXES } from "../src/core/restrictedUrls.js";
import { makePreviewStorageKey, previewPrefKeysToPrune } from "../src/core/previewPrefs.js";
import { normalizeLightboxUrl } from "../src/core/lightboxUrl.js";
import {
  estimateBase64Bytes,
  MAX_DOWNLOAD_BASE64_CHARS,
  MAX_ZIP_TOTAL_BYTES
} from "../src/core/downloadLimits.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

test("restricted URL prefixes cover popup and service-worker schemes", () => {
  assert.ok(RESTRICTED_URL_PREFIXES.includes("view-source:"));
  assert.ok(RESTRICTED_URL_PREFIXES.includes("chrome-untrusted://"));
  assert.equal(isUnsupportedPageUrl("https://example.com"), false);
  assert.equal(isUnsupportedPageUrl("file:///tmp/page.html"), true);
});

test("generation cache normalizes snapshots and evicts least-recently-used entries", () => {
  assert.equal(normalizeGenerationCache({ palette: "bad" }), null);
  const cache = createBoundedGenerationCache({ maxEntries: 2, maxBytes: 10_000 });
  cache.set("1::a", { palette: [{ hex: "#111" }] });
  cache.set("2::b", { palette: [{ hex: "#222" }] });
  cache.get("1::a");
  cache.set("3::c", { palette: [{ hex: "#333" }] });
  assert.equal(cache.has("2::b"), false);
  assert.equal(cache.has("1::a"), true);
  assert.equal(cache.has("3::c"), true);
  cache.deleteForTab(1);
  assert.equal(cache.has("1::a"), false);
  assert.deepEqual(cacheKeysForTab(["1::a", "12::b", "1::c"], 1), ["1::a", "1::c"]);
});

test("preview preference pruning drops stale and overflow keys", () => {
  const now = Date.now();
  const stored = {
    "prism.previewOnPage.https://a.com/": { enabled: true, updatedAt: now - 1000 },
    "prism.previewOnPage.https://b.com/": { enabled: true, updatedAt: now - 91 * 24 * 60 * 60 * 1000 },
    "prism.analytics.clientId": "keep"
  };
  const stale = previewPrefKeysToPrune(stored, { now, maxEntries: 1, ttlMs: 90 * 24 * 60 * 60 * 1000 });
  assert.ok(stale.includes("prism.previewOnPage.https://b.com/"));
  assert.equal(makePreviewStorageKey("https://example.com/docs"), "prism.previewOnPage.https://example.com/docs");
  assert.equal(makePreviewStorageKey("chrome://extensions"), null);
});

test("lightbox URL allowlist rejects unsupported schemes", () => {
  assert.equal(normalizeLightboxUrl("https://cdn.example/a.png"), "https://cdn.example/a.png");
  assert.equal(normalizeLightboxUrl("javascript:alert(1)"), null);
  assert.equal(normalizeLightboxUrl("file:///tmp/a.png"), null);
});

test("download payload estimates stay within configured caps", () => {
  assert.equal(estimateBase64Bytes("AQID"), 3);
  assert.ok(MAX_DOWNLOAD_BASE64_CHARS > MAX_ZIP_TOTAL_BYTES);
});

test("panel teardown, shadow isolation, and asset stamp cleanup are wired", () => {
  const toggle = readFileSync(join(root, "src/content/togglePanel.js"), "utf8");
  assert.match(toggle, /attachShadow\(\{\s*mode:\s*"closed"\s*\}\)/);
  assert.match(toggle, /setAttribute\(\s*"allow",\s*"clipboard-write \*"\s*\)/);
  assert.ok(
    toggle.indexOf('setAttribute("allow", "clipboard-write *")') < toggle.indexOf("iframe.src = panelUrl"),
    "panel iframe must set allow before src"
  );
  assert.match(toggle, /AbortController/);
  assert.match(toggle, /__prismTeardownPanel/);
  assert.match(toggle, /removeEventListener|abort\.abort/);

  const assets = readFileSync(join(root, "src/content/extractAssets.js"), "utf8");
  assert.match(assets, /__prismClearAssetHighlight/);
  assert.doesNotMatch(assets, /setAttribute\(DOM_ATTR/);
  assert.doesNotMatch(assets, /out\.push\(\.\.\./);

  const highlight = readFileSync(join(root, "src/content/highlightFont.js"), "utf8");
  assert.match(highlight, /REFRESH_DEBOUNCE_MS/);
  assert.match(highlight, /SCAN_BUDGET_MS/);
  assert.match(highlight, /visibilitychange/);

  const extract = readFileSync(join(root, "src/content/extractInPage.js"), "utf8");
  assert.match(extract, /function collectScanNodes/);
  assert.doesNotMatch(extract, /\[class\*='prism'\]/);

  const download = readFileSync(join(root, "src/popup/downloadAsset.js"), "utf8");
  assert.match(download, /MAX_ASSET_BYTES/);
  assert.match(download, /base64/);

  const lightbox = readFileSync(join(root, "src/content/imageLightbox.js"), "utf8");
  assert.match(lightbox, /normalizeLightboxUrl/);

  const worker = readFileSync(join(root, "src/background/service-worker.js"), "utf8");
  assert.match(worker, /createBoundedGenerationCache/);
  assert.match(worker, /prism\.pendingDownloads/);
  assert.match(worker, /isUnsupportedPageUrl/);
});
