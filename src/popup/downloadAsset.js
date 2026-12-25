/**
 * Download helpers for page assets. Uses chrome.downloads via the service
 * worker so original remote URLs can be saved without host_permissions.
 * Multi-select packs files into a ZIP when bytes can be read in-page.
 */

import { uint8ToBase64 } from "../core/downloadBytesUrl.js";
import {
  ASSET_FETCH_TIMEOUT_MS,
  MAX_ASSET_BYTES,
  MAX_ZIP_TOTAL_BYTES
} from "../core/downloadLimits.js";
import { dataUrlToSvgMarkup, ensureSvgXmlns, extractSvgRoot } from "../core/inlineSvg.js";
import { sanitizeSvgMarkup } from "../core/svgSanitize.js";
import { isLikelySvgUrl } from "../core/assetUtils.js";
import { buildZipStore } from "../core/zipStore.js";

export function buildDownloadFilename(asset) {
  if (!asset) return "asset.bin";
  const name = asset.filename || "asset";
  return String(name).replace(/^[/\\]+/, "");
}

/** Deduplicate filenames inside a ZIP (`a.png`, `a-2.png`, …). */
export function uniqueZipEntryNames(assets) {
  const used = new Map();
  return (assets || []).map((asset) => {
    const base = buildDownloadFilename(asset) || "asset.bin";
    const next = (used.get(base) || 0) + 1;
    used.set(base, next);
    if (next === 1) return base;
    const dot = base.lastIndexOf(".");
    if (dot > 0) return `${base.slice(0, dot)}-${next}${base.slice(dot)}`;
    return `${base}-${next}`;
  });
}

function sendDownloadMessage(payload) {
  if (!chrome?.runtime?.sendMessage) {
    return Promise.resolve({ ok: false, error: "unavailable" });
  }

  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(payload, (result) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message || "runtime-error" });
          return;
        }
        resolve(result || { ok: false, error: "no-response" });
      });
    } catch (error) {
      resolve({ ok: false, error: error?.message || "send-failed" });
    }
  });
}

/**
 * Ask the background service worker to download `asset.url` with the original
 * filename when available. Resolves `{ ok, error? }` — never reports success
 * when the browser marks the download interrupted or denied.
 */
export async function downloadAsset(asset) {
  if (!asset?.url) {
    return { ok: false, error: "missing-url" };
  }

  const filename = buildDownloadFilename(asset);
  const response = await sendDownloadMessage({
    type: "prism-download-asset",
    url: asset.url,
    filename
  });

  if (!response?.ok) {
    return {
      ok: false,
      error: response?.error || "download-failed"
    };
  }
  return { ok: true, downloadId: response.downloadId };
}

async function downloadZipBytes(bytes, filename) {
  const u8 =
    bytes instanceof Uint8Array
      ? bytes
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : null;
  if (!u8) {
    return { ok: false, error: "download-failed" };
  }

  // Send base64 — MV3 SW messaging can turn ArrayBuffer into a useless Object,
  // and URL.createObjectURL is often missing in the service worker.
  const response = await sendDownloadMessage({
    type: "prism-download-bytes",
    base64: uint8ToBase64(u8),
    filename,
    mime: "application/zip"
  });

  if (!response?.ok) {
    return { ok: false, error: response?.error || "download-failed" };
  }
  return { ok: true, downloadId: response.downloadId };
}

/**
 * Read asset bytes in the page (same-origin + CORS-allowed). Data/blob URLs
 * are fetched from the extension context.
 * @returns {Promise<Map<string, Uint8Array|null>>}
 */
function decodeBase64Bytes(base64) {
  if (typeof base64 !== "string" || !base64) return null;
  try {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function readResponseBytes(res, maxBytes) {
  const declared = Number(res.headers?.get?.("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > maxBytes) return null;
  return new Uint8Array(buffer);
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);
  try {
    return await fetch(url, controller ? { ...options, signal: controller.signal } : options);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAssetBytes(assets, tabId) {
  const byId = new Map();
  const needPage = [];
  let totalBytes = 0;

  for (const asset of assets || []) {
    if (!asset?.id) continue;
    const url = asset.url;
    if (!url || typeof url !== "string") {
      byId.set(asset.id, null);
      continue;
    }

    if (url.startsWith("data:")) {
      try {
        const res = await fetchWithTimeout(url, {}, ASSET_FETCH_TIMEOUT_MS);
        if (!res.ok) throw new Error("bad-status");
        const bytes = await readResponseBytes(res, MAX_ASSET_BYTES);
        if (!bytes || totalBytes + bytes.byteLength > MAX_ZIP_TOTAL_BYTES) {
          byId.set(asset.id, null);
          continue;
        }
        totalBytes += bytes.byteLength;
        byId.set(asset.id, bytes);
      } catch {
        byId.set(asset.id, null);
      }
      continue;
    }

    // Page blob: URLs are origin-scoped; read them in the tab, not the popup.
    needPage.push({ id: asset.id, url });
  }

  if (!needPage.length) return byId;

  if (!tabId || !chrome?.scripting?.executeScript) {
    for (const item of needPage) byId.set(item.id, null);
    return byId;
  }

  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: async (items, caps) => {
        const out = [];
        let packed = 0;
        const toBase64 = (u8) => {
          const chunk = 0x8000;
          let binary = "";
          for (let i = 0; i < u8.length; i += chunk) {
            binary += String.fromCharCode(...u8.subarray(i, i + chunk));
          }
          return btoa(binary);
        };
        for (const item of items) {
          if (packed >= caps.maxTotalBytes) {
            out.push({ id: item.id, ok: false });
            continue;
          }
          const controller = typeof AbortController === "function" ? new AbortController() : null;
          const timer = setTimeout(() => controller?.abort(), caps.timeoutMs);
          try {
            const isBlob = item.url.startsWith("blob:");
            const attempt = (credentials) =>
              fetch(item.url, {
                credentials,
                cache: "force-cache",
                mode: isBlob ? "same-origin" : "cors",
                signal: controller?.signal
              });
            let res;
            try {
              res = await attempt(isBlob ? "omit" : "include");
            } catch (error) {
              if (isBlob) throw error;
              // `Access-Control-Allow-Origin: *` rejects credentialed requests;
              // public static assets (most icons) load fine without cookies.
              res = await attempt("omit");
            }
            if (!res.ok) throw new Error("bad-status");
            const declared = Number(res.headers?.get?.("content-length"));
            if (Number.isFinite(declared) && declared > caps.maxAssetBytes) {
              throw new Error("too-large");
            }
            const buffer = await res.arrayBuffer();
            if (buffer.byteLength > caps.maxAssetBytes) throw new Error("too-large");
            if (packed + buffer.byteLength > caps.maxTotalBytes) throw new Error("too-large");
            packed += buffer.byteLength;
            out.push({ id: item.id, ok: true, base64: toBase64(new Uint8Array(buffer)) });
          } catch {
            out.push({ id: item.id, ok: false });
          } finally {
            clearTimeout(timer);
          }
        }
        return out;
      },
      args: [
        needPage,
        {
          maxAssetBytes: MAX_ASSET_BYTES,
          maxTotalBytes: Math.max(0, MAX_ZIP_TOTAL_BYTES - totalBytes),
          timeoutMs: ASSET_FETCH_TIMEOUT_MS
        }
      ]
    });

    for (const row of result || []) {
      if (!row?.id) continue;
      const bytes = row.ok ? decodeBase64Bytes(row.base64) : null;
      if (bytes?.byteLength && totalBytes + bytes.byteLength <= MAX_ZIP_TOTAL_BYTES) {
        totalBytes += bytes.byteLength;
        byId.set(row.id, bytes);
      } else {
        byId.set(row.id, null);
      }
    }
  } catch {
    for (const item of needPage) byId.set(item.id, null);
  }

  return byId;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Pack selected assets into one ZIP when possible. Falls back to individual
 * chrome.downloads when no bytes can be read (typical CORS blocks).
 */
export async function downloadAssetsAsZip(assets, { tabId, zipFilename } = {}) {
  const list = Array.isArray(assets) ? assets.filter(Boolean) : [];
  if (!list.length) return { ok: false, error: "missing-url", mode: "none" };

  const names = uniqueZipEntryNames(list);
  const bytesById = await fetchAssetBytes(list, tabId);
  const entries = [];
  let missed = 0;

  list.forEach((asset, index) => {
    const data = bytesById.get(asset.id);
    if (data?.byteLength) {
      entries.push({ name: names[index], data });
    } else {
      missed += 1;
    }
  });

  if (!entries.length) {
    let failed = 0;
    for (const asset of list) {
      const result = await downloadAsset(asset);
      if (!result.ok) failed += 1;
      await delay(120);
    }
    return {
      ok: failed < list.length,
      mode: "individual",
      packed: 0,
      failed,
      total: list.length
    };
  }

  const zipBytes = buildZipStore(entries);
  const filename = (zipFilename || "prism-assets.zip").replace(/^[/\\]+/, "");
  const response = await downloadZipBytes(zipBytes, filename);

  if (!response.ok) {
    return {
      ok: false,
      mode: "zip",
      error: response.error || "download-failed",
      packed: entries.length,
      failed: missed,
      total: list.length
    };
  }

  // Assets blocked by CORS still go through chrome.downloads one-by-one.
  let leftoverFailed = 0;
  if (missed > 0) {
    for (const asset of list) {
      const data = bytesById.get(asset.id);
      if (data?.byteLength) continue;
      const single = await downloadAsset(asset);
      if (!single.ok) leftoverFailed += 1;
      await delay(120);
    }
  }

  return {
    ok: true,
    mode: "zip",
    packed: entries.length,
    failed: leftoverFailed,
    skippedFromZip: missed,
    total: list.length,
    downloadId: response.downloadId
  };
}

export function downloadErrorMessage(code) {
  switch (code) {
    case "missing-url":
      return "This asset has no downloadable URL.";
    case "invalid-url":
      return "This asset URL can’t be downloaded.";
    case "inaccessible":
      return "This asset couldn’t be reached (blocked, private, or unavailable).";
    case "interrupted":
      return "The download was interrupted before it finished.";
    case "denied":
      return "The download was blocked by the browser.";
    case "unavailable":
      return "Downloads aren’t available in this context.";
    default:
      return "Download failed. Try opening the asset URL in a new tab.";
  }
}

/** True when an icon tile can offer “copy SVG code”. */
export function assetSupportsSvgCopy(asset) {
  if (!asset?.url) return false;
  if (asset.format === "svg") return true;
  return isLikelySvgUrl(asset.url);
}

/**
 * Resolve SVG source for clipboard copy: decode data URLs first, otherwise
 * fetch bytes (same path as ZIP packing) and decode as UTF-8 text.
 */
export async function resolveSvgMarkup(asset, tabId) {
  if (!assetSupportsSvgCopy(asset)) return null;

  const toMarkup = (raw) => {
    const root = extractSvgRoot(sanitizeSvgMarkup(raw));
    return root ? ensureSvgXmlns(root) : null;
  };

  const fromData = toMarkup(dataUrlToSvgMarkup(asset.url));
  if (fromData) return fromData;

  const bytesById = await fetchAssetBytes([asset], tabId);
  const bytes = bytesById.get(asset.id);
  if (!bytes?.byteLength) return null;

  let text = "";
  try {
    text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
  return toMarkup(text);
}
