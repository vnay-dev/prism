import { createDownloadUrlFromBytes } from "../core/downloadBytesUrl.js";
import { createBoundedGenerationCache } from "../core/generationCache.js";
import { isUnsupportedPageUrl } from "../core/restrictedUrls.js";
import { createRuntimeMessageListener, validateDownloadUrl } from "./messageHandler.js";

const IS_DEV_BUILD = /\bdev\b/i.test(chrome.runtime.getManifest().name);
const PENDING_DOWNLOADS_KEY = "prism.pendingDownloads";

/** In-memory page results so reopening Prism on the same tab can skip a re-scan. */
const generationCacheByPage = createBoundedGenerationCache();
const colorViewModeByExtension = { value: "roles" };
/** Tab-scoped bind tokens for the in-page panel MessageChannel handshake. */
const panelSessionByTab = new Map();

function applyBuildBadge() {
  if (!IS_DEV_BUILD) return;
  chrome.action.setBadgeText({ text: "DEV" });
  chrome.action.setBadgeBackgroundColor({ color: "#d92d20" });
  chrome.action.setBadgeTextColor?.({ color: "#fdfdfd" });
}

chrome.runtime.onInstalled.addListener(applyBuildBadge);
chrome.runtime.onStartup.addListener(applyBuildBadge);
applyBuildBadge();

/** Track download completion so the popup never claims success on failure. */
const pendingDownloads = new Map();
const downloadsApi = chrome.downloads;

function sessionStore() {
  return chrome.storage?.session || null;
}

async function readPendingDownloadIds() {
  const store = sessionStore();
  if (!store?.get) return [];
  try {
    const data = await store.get(PENDING_DOWNLOADS_KEY);
    const ids = data?.[PENDING_DOWNLOADS_KEY];
    return Array.isArray(ids) ? ids.filter((id) => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

async function writePendingDownloadIds(ids) {
  const store = sessionStore();
  if (!store?.set) return;
  try {
    await store.set({ [PENDING_DOWNLOADS_KEY]: [...new Set(ids)] });
  } catch {
    /* session storage may be unavailable */
  }
}

async function rememberPendingDownload(downloadId) {
  const ids = await readPendingDownloadIds();
  ids.push(downloadId);
  await writePendingDownloadIds(ids);
}

async function forgetPendingDownload(downloadId) {
  const ids = (await readPendingDownloadIds()).filter((id) => id !== downloadId);
  await writePendingDownloadIds(ids);
}

function settleDownload(downloadId, result) {
  const pending = pendingDownloads.get(downloadId);
  if (!pending) {
    void forgetPendingDownload(downloadId);
    return;
  }
  pendingDownloads.delete(downloadId);
  clearTimeout(pending.timer);
  pending.resolve(result);
  void forgetPendingDownload(downloadId);
}

function watchDownload(downloadId, resolve) {
  const scheduleCheck = () =>
    setTimeout(() => {
      if (!pendingDownloads.has(downloadId)) return;
      if (!downloadsApi.search) {
        settleDownload(downloadId, { ok: false, error: "interrupted" });
        return;
      }
      downloadsApi.search({ id: downloadId }, (items) => {
        if (!pendingDownloads.has(downloadId)) return;
        const item = items?.[0];
        if (item?.state === "complete") {
          settleDownload(downloadId, { ok: true, downloadId });
          return;
        }
        if (!item || item.state === "interrupted") {
          settleDownload(downloadId, {
            ok: false,
            error: item?.error === "USER_CANCELED" ? "denied" : "interrupted"
          });
          return;
        }
        const pending = pendingDownloads.get(downloadId);
        if (pending) pending.timer = scheduleCheck();
      });
    }, 60000);

  pendingDownloads.set(downloadId, {
    resolve: resolve || (() => {}),
    timer: scheduleCheck()
  });
}

if (downloadsApi?.onChanged) {
  downloadsApi.onChanged.addListener((delta) => {
    if (!pendingDownloads.has(delta.id)) return;
    if (delta.state?.current === "complete") {
      settleDownload(delta.id, { ok: true, downloadId: delta.id });
      return;
    }
    if (delta.state?.current === "interrupted") {
      settleDownload(delta.id, {
        ok: false,
        error: delta.error?.current === "USER_CANCELED" ? "denied" : "interrupted"
      });
    }
  });
}

async function restorePendingDownloads() {
  const ids = await readPendingDownloadIds();
  if (!ids.length || !downloadsApi?.search) return;
  for (const downloadId of ids) {
    if (pendingDownloads.has(downloadId)) continue;
    downloadsApi.search({ id: downloadId }, (items) => {
      const item = items?.[0];
      if (!item || item.state === "complete" || item.state === "interrupted") {
        void forgetPendingDownload(downloadId);
        return;
      }
      watchDownload(downloadId, () => {});
    });
  }
}

void restorePendingDownloads();

function downloadAssetViaApi(url, filename) {
  return new Promise((resolve) => {
    if (!downloadsApi?.download) {
      resolve({ ok: false, error: "unavailable" });
      return;
    }

    const urlCheck = validateDownloadUrl(url);
    if (!urlCheck.ok) {
      resolve({ ok: false, error: urlCheck.error });
      return;
    }

    const options = {
      url,
      conflictAction: "uniquify",
      saveAs: false
    };
    if (filename && typeof filename === "string") {
      options.filename = filename.replace(/^[/\\]+/, "");
    }

    try {
      downloadsApi.download(options, (downloadId) => {
        if (chrome.runtime.lastError || typeof downloadId !== "number") {
          const message = chrome.runtime.lastError?.message || "";
          const lower = message.toLowerCase();
          let error = "download-failed";
          if (lower.includes("invalid") || lower.includes("not allowed")) error = "invalid-url";
          else if (lower.includes("network") || lower.includes("server")) error = "inaccessible";
          else if (lower.includes("denied") || lower.includes("cancel")) error = "denied";
          resolve({ ok: false, error });
          return;
        }

        void rememberPendingDownload(downloadId);
        watchDownload(downloadId, resolve);
      });
    } catch (error) {
      resolve({ ok: false, error: error?.message || "download-failed" });
    }
  });
}

const messageDeps = {
  generationCache: generationCacheByPage,
  colorViewMode: colorViewModeByExtension,
  downloadAsset: downloadAssetViaApi,
  createObjectUrlFromBytes: createDownloadUrlFromBytes,
  runtimeId: chrome.runtime.id,
  panelSessions: panelSessionByTab
};

chrome.runtime.onMessage.addListener(createRuntimeMessageListener(messageDeps));

if (chrome.tabs?.onRemoved) {
  chrome.tabs.onRemoved.addListener((tabId) => {
    generationCacheByPage.deleteForTab(tabId);
    panelSessionByTab.delete(tabId);
  });
}

if (chrome.tabs?.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.url || changeInfo.status === "loading") {
      generationCacheByPage.deleteForTab(tabId);
      panelSessionByTab.delete(tabId);
    }
  });
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id) return;

  const url = tab.url || "";
  const isRestricted = isUnsupportedPageUrl(url);
  const popupUrl = chrome.runtime.getURL(
    isRestricted ? "src/popup/index.html?context=restricted" : "src/popup/index.html"
  );

  if (isRestricted) {
    await chrome.windows.create({
      url: popupUrl,
      type: "popup",
      width: 396,
      height: 220,
      focused: true
    });
    return;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/content/togglePanel.js"],
      // Don't wait for a busy page's document_idle — open the shell right away.
      injectImmediately: true
    });
  } catch (_error) {
    const fallbackUrl = `${popupUrl}${popupUrl.includes("?") ? "&" : "?"}tabId=${tab.id}`;
    await chrome.windows.create({
      url: fallbackUrl,
      type: "popup",
      width: 412,
      height: 520,
      focused: true
    });
  }
});
