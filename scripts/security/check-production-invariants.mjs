/**
 * Fail CI when review-hardened production invariants regress.
 * Policy source: QUALITY.md
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const defaultRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

function read(root, rel) {
  return readFileSync(join(root, rel), "utf8");
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function requireMatch(failures, rel, source, pattern, message) {
  if (!pattern.test(source)) failures.push(`${rel}: ${message}`);
}

function forbidMatch(failures, rel, source, pattern, message) {
  if (pattern.test(source)) failures.push(`${rel}: ${message}`);
}

/**
 * @param {string} [root]
 * @returns {string[]}
 */
export function collectInvariantFailures(root = defaultRoot) {
  const failures = [];
  const manifest = JSON.parse(read(root, "manifest.json"));
  const war = manifest.web_accessible_resources?.[0] || {};
  const resources = Array.isArray(war.resources) ? war.resources : [];

  if (resources.includes("src/popup/*") || resources.includes("src/popup/**")) {
    failures.push("manifest.json: web_accessible_resources must not expose src/popup/*");
  }
  for (const needed of [
    "src/popup/*.html",
    "src/popup/*.js",
    "src/popup/*.css",
    "src/popup/assets/*",
    "src/core/*.js"
  ]) {
    if (!resources.includes(needed)) {
      failures.push(`manifest.json: missing narrowed WAR entry ${needed}`);
    }
  }
  if (war.use_dynamic_url !== true) {
    failures.push("manifest.json: web_accessible_resources.use_dynamic_url must be true");
  }

  const files = {
    toggle: ["src/content/togglePanel.js", read(root, "src/content/togglePanel.js")],
    app: ["src/popup/App.js", read(root, "src/popup/App.js")],
    picker: ["src/popup/colorPickerFrame.js", read(root, "src/popup/colorPickerFrame.js")],
    assets: ["src/content/extractAssets.js", read(root, "src/content/extractAssets.js")],
    extract: ["src/content/extractInPage.js", read(root, "src/content/extractInPage.js")],
    highlight: ["src/content/highlightFont.js", read(root, "src/content/highlightFont.js")],
    preview: ["src/content/previewColor.js", read(root, "src/content/previewColor.js")],
    lightbox: ["src/content/imageLightbox.js", read(root, "src/content/imageLightbox.js")],
    worker: ["src/background/service-worker.js", read(root, "src/background/service-worker.js")],
    handler: ["src/background/messageHandler.js", read(root, "src/background/messageHandler.js")],
    download: ["src/popup/downloadAsset.js", read(root, "src/popup/downloadAsset.js")],
    errors: ["src/popup/errors.js", read(root, "src/popup/errors.js")],
    gradients: ["src/core/curateGradients.js", read(root, "src/core/curateGradients.js")]
  };

  const messagingFiles = [files.app, files.picker, files.toggle];
  for (const [rel, source] of messagingFiles) {
    forbidMatch(
      failures,
      rel,
      stripComments(source),
      /postMessage\s*\([^)]*["']\*["']/,
      'must not broadcast panel traffic with postMessage(..., "*")'
    );
  }

  requireMatch(failures, files.toggle[0], files.toggle[1], /new MessageChannel\s*\(/, "must bind iframes with MessageChannel");
  requireMatch(failures, files.toggle[0], files.toggle[1], /attachShadow\(\s*\{\s*mode:\s*"closed"\s*\}\)/, "panel host must use closed Shadow DOM");
  requireMatch(failures, files.toggle[0], files.toggle[1], /AbortController/, "panel listeners must be abortable");
  requireMatch(failures, files.toggle[0], files.toggle[1], /__prismTeardownPanel/, "panel injection must register teardown");
  requireMatch(failures, files.toggle[0], files.toggle[1], /data-prism-panel-host/, "panel host must use an ownership attribute");
  forbidMatch(
    failures,
    files.toggle[0],
    files.toggle[1],
    /getElementById\(\s*HOST_ID\s*\)[\s\S]{0,80}existing\.remove\(\)/,
    "must not delete a foreign #prism-panel-host node"
  );

  requireMatch(failures, files.app[0], files.app[1], /embeddedPort/, "embedded panel must talk over the bound port");
  requireMatch(failures, files.app[0], files.app[1], /isSafeGradientCss/, "picker gradient CSS must be validated");
  requireMatch(failures, files.app[0], files.app[1], /previewPrefKeysToPrune/, "preview preferences must be pruned");
  requireMatch(failures, files.app[0], files.app[1], /EXTRACTION_TIMEOUT_MS = 12000/, "popup extraction timeout must stay aligned with the scan budget");
  requireMatch(failures, files.picker[0], files.picker[1], /hostPort/, "picker iframe must talk over the bound port");
  requireMatch(failures, files.gradients[0], files.gradients[1], /export function isSafeGradientCss/, "gradient CSS allowlist helper must exist");

  requireMatch(failures, files.assets[0], files.assets[1], /function safeDecodeFragmentId/, "asset extraction must decode fragments safely");
  requireMatch(failures, files.assets[0], files.assets[1], /function sanitizeSvgMarkup/, "asset extraction must sanitize SVG markup");
  requireMatch(failures, files.assets[0], files.assets[1], /__prismClearAssetHighlight/, "asset stamp cleanup hook must exist");
  forbidMatch(failures, files.assets[0], files.assets[1], /symbol\.innerHTML/, "must not fall back to raw symbol.innerHTML");
  forbidMatch(failures, files.assets[0], files.assets[1], /decodeURIComponent\(\s*href\.slice/, "must not decode URI fragments unguarded");
  forbidMatch(failures, files.assets[0], files.assets[1], /setAttribute\(\s*DOM_ATTR/, "must not stamp permanent data-prism-asset-id attributes");
  forbidMatch(failures, files.assets[0], files.assets[1], /out\.push\(\.\.\./, "queryAllDeep must not spread large node lists");

  requireMatch(failures, files.extract[0], files.extract[1], /function collectScanNodes/, "color/font extraction must walk open shadow roots");
  requireMatch(failures, files.extract[0], files.extract[1], /startedAt = performance\.now\(\)/, "extraction clock must start before font waiting");
  forbidMatch(failures, files.extract[0], files.extract[1], /\[class\*='prism'\]/, "syntax skipping must not match every prism* class");
  requireMatch(failures, files.extract[0], files.extract[1], /data-prism-panel-host/, "extraction must skip the owned panel host");

  requireMatch(failures, files.highlight[0], files.highlight[1], /REFRESH_DEBOUNCE_MS/, "font highlight refreshes must be debounced");
  requireMatch(failures, files.highlight[0], files.highlight[1], /SCAN_BUDGET_MS/, "font highlight rescans must be time-budgeted");
  requireMatch(failures, files.highlight[0], files.highlight[1], /visibilitychange/, "font highlight must pause while the tab is hidden");

  requireMatch(failures, files.preview[0], files.preview[1], /data-prism-panel-host/, "preview must skip the owned panel host");
  requireMatch(failures, files.preview[0], files.preview[1], /parseNormalizedCssColor|fillStyle/, "preview must parse modern CSS colors");

  requireMatch(failures, files.lightbox[0], files.lightbox[1], /normalizeLightboxUrl/, "lightbox must allowlist image URL protocols");
  forbidMatch(failures, files.lightbox[0], stripComments(files.lightbox[1]), /img\.src\s*=\s*url\b/, "lightbox must not assign an unchecked URL");

  requireMatch(failures, files.worker[0], files.worker[1], /createBoundedGenerationCache/, "generation cache must be bounded");
  requireMatch(failures, files.worker[0], files.worker[1], /deleteForTab/, "generation cache must clear on tab lifecycle events");
  requireMatch(failures, files.worker[0], files.worker[1], /prism\.pendingDownloads/, "pending downloads must persist across worker restarts");
  requireMatch(failures, files.worker[0], files.worker[1], /isUnsupportedPageUrl/, "service worker must use shared restricted-URL rules");
  requireMatch(failures, files.worker[0], files.worker[1], /downloadsApi\.search/, "download timeout must re-check Chrome download state");

  requireMatch(failures, files.handler[0], files.handler[1], /isExtensionPageSender/, "message handler must authorize extension-page senders");
  requireMatch(failures, files.handler[0], files.handler[1], /isContentScriptSender/, "message handler must authorize content-script senders");
  requireMatch(failures, files.handler[0], files.handler[1], /MAX_DOWNLOAD_BASE64_CHARS|MAX_ZIP_TOTAL_BYTES/, "download-bytes must enforce a size cap");
  requireMatch(failures, files.handler[0], files.handler[1], /normalizeGenerationCache/, "cache writes must validate snapshot shape");

  requireMatch(failures, files.download[0], files.download[1], /MAX_ASSET_BYTES/, "ZIP packing must cap per-asset bytes");
  requireMatch(failures, files.download[0], files.download[1], /MAX_ZIP_TOTAL_BYTES/, "ZIP packing must cap total bytes");
  requireMatch(failures, files.download[0], files.download[1], /ASSET_FETCH_TIMEOUT_MS/, "ZIP packing must time out asset fetches");
  requireMatch(failures, files.download[0], files.download[1], /base64/, "page byte transfer must use base64");
  requireMatch(
    failures,
    files.download[0],
    files.download[1],
    /attempt\(isBlob\s*\?\s*"omit"\s*:\s*"include"\)[\s\S]{0,400}attempt\("omit"\)/,
    "http(s) page fetches must try credentials include first, then retry once with omit"
  );
  requireMatch(failures, files.download[0], files.download[1], /extractSvgRoot/, "SVG copy must tolerate leading comments/doctype");
  requireMatch(failures, "src/popup/App.js", files.app[1], /copyTextToClipboard\(markup\)/, "SVG copy must use the clipboard fallback helper");
  requireMatch(failures, "src/popup/App.js", files.app[1], /showCopyError/, "copy failures must keep extracted results visible");
  requireMatch(
    failures,
    files.toggle[0],
    files.toggle[1],
    /setAttribute\(\s*"allow",\s*"clipboard-write \*"\s*\)/,
    "panel iframes must delegate clipboard-write before navigation"
  );
  const clipboardHelper = read(root, "src/popup/clipboardText.js");
  requireMatch(
    failures,
    "src/popup/clipboardText.js",
    clipboardHelper,
    /execCommand\?\.\("copy"\)/,
    "clipboard helper must keep the execCommand fallback"
  );
  requireMatch(
    failures,
    "src/popup/exportPaletteCss.js",
    read(root, "src/popup/exportPaletteCss.js"),
    /copyTextToClipboard\(css\)/,
    "Copy CSS must use the clipboard fallback helper"
  );
  requireMatch(
    failures,
    "src/popup/exportPaletteSvg.js",
    read(root, "src/popup/exportPaletteSvg.js"),
    /copyTextToClipboard\(svg\)/,
    "palette SVG copy must use the clipboard fallback helper"
  );
  for (const name of readdirSync(join(root, "src/popup"))) {
    if (!name.endsWith(".js") || name === "clipboardText.js") continue;
    forbidMatch(
      failures,
      `src/popup/${name}`,
      stripComments(read(root, `src/popup/${name}`)),
      /navigator\.clipboard\.writeText/,
      "text clipboard writes must go through copyTextToClipboard"
    );
  }
  requireMatch(failures, "src/core/inlineSvg.js", read(root, "src/core/inlineSvg.js"), /export function decodeDataUrlPayload/, "data-URL SVG decode must be lenient about stray %");

  const inspect = read(root, "src/content/inspectFontText.js");
  requireMatch(failures, "src/content/inspectFontText.js", inspect, /AbortController/, "font hover inspector listeners must be abortable");
  requireMatch(failures, "src/content/inspectFontText.js", inspect, /requestAnimationFrame/, "font hover inspector must throttle to one lookup per frame");
  requireMatch(failures, "src/content/inspectFontText.js", inspect, /attachShadow\(\s*\{\s*mode:\s*"closed"\s*\}\)/, "font hover inspector UI must use closed Shadow DOM");
  forbidMatch(failures, "src/content/inspectFontText.js", stripComments(inspect), /setAttribute\(\s*"data-prism-panel-host"/, "font hover inspector must not impersonate the panel host");
  requireMatch(failures, files.toggle[0], files.toggle[1], /__prismClearFontInspect/, "panel teardown must clear the font hover inspector");

  requireMatch(failures, files.errors[0], files.errors[1], /restrictedUrls\.js/, "popup restricted-URL checks must use the shared module");

  const quality = read(root, "QUALITY.md");
  requireMatch(failures, "QUALITY.md", quality, /Review learning loop/, "quality spec must keep the review learning loop");

  const gitleaks = read(root, ".gitleaks.toml");
  requireMatch(
    failures,
    ".gitleaks.toml",
    gitleaks,
    /\[extend\][\s\S]*useDefault\s*=\s*true/,
    "gitleaks config must extend the default ruleset"
  );
  forbidMatch(
    failures,
    ".gitleaks.toml",
    gitleaks,
    /disabledRules\s*=/,
    "gitleaks config must not disable default detectors"
  );
  requireMatch(
    failures,
    ".gitleaks.toml",
    gitleaks,
    /targetRules\s*=\s*\["generic-api-key"\]/,
    "historical fixture allowlist must stay scoped to generic-api-key"
  );
  requireMatch(
    failures,
    ".gitleaks.toml",
    gitleaks,
    /\^123e4567-e89b-42d3-a456-426614174000\$/,
    "historical panel-session fixture UUID must stay exactly allowlisted"
  );
  requireMatch(
    failures,
    ".gitleaks.toml",
    gitleaks,
    /tests\/panelMessages\\\.test\\\.js\$/,
    "historical fixture allowlist must stay limited to panelMessages.test.js"
  );
  requireMatch(
    failures,
    ".gitleaks.toml",
    gitleaks,
    /tests\/messageHandler\\\.test\\\.js\$/,
    "historical fixture allowlist must stay limited to messageHandler.test.js"
  );
  forbidMatch(
    failures,
    ".gitleaks.toml",
    gitleaks,
    /src\//,
    "gitleaks allowlist must not cover extension source files"
  );
  requireMatch(
    failures,
    "tests/panelMessages.test.js",
    read(root, "tests/panelMessages.test.js"),
    /crypto\.randomUUID\(\)/,
    "panel message tests must generate session fixtures at runtime"
  );
  requireMatch(
    failures,
    "tests/messageHandler.test.js",
    read(root, "tests/messageHandler.test.js"),
    /crypto\.randomUUID\(\)/,
    "message handler tests must generate session fixtures at runtime"
  );

  return failures;
}

export function assertProductionInvariants(root = defaultRoot) {
  const failures = collectInvariantFailures(root);
  if (failures.length) {
    const error = new Error(
      `check-production-invariants: ${failures.length} failure(s)\n- ${failures.join("\n- ")}`
    );
    error.failures = failures;
    throw error;
  }
}

const isDirectRun =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isDirectRun) {
  try {
    assertProductionInvariants();
    console.log("check-production-invariants: OK");
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
