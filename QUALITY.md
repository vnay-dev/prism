# Prism production quality invariants

This document is the durable record of defects found in production-style review.
A finding is not “done” when the code changes. It is done when the invariant is
written here **and** a gate or test fails if the invariant regresses.

Reviewers should load this file as a spec. If `npm run security:invariants` and
`npm test` pass, do **not** re-open a historical finding that this document
already covers. Do flag:

- a regression of an invariant below
- a bypass, weakened, or deleted gate
- a new defect that these invariants do not yet cover

## Review learning loop

Every time a code-review or PR-review finding is accepted and fixed:

1. Fix the defect and add or extend a regression test.
2. Decide whether the finding is a **class of defect** (trust boundary, unbounded
   work, missing cleanup, unsafe parse, sender check, timeout, DOM ownership).
3. If it is a class of defect, add or tighten an invariant in this file.
4. Encode that invariant in `scripts/security/check-production-invariants.mjs`
   and/or a unit test so CI fails on regression.
5. Update `ARCHITECTURE.md`, `PRIVACY.md`, `.github/SECURITY_GATES.md`, or the
   PR-review skill when the documented contract changed.
6. Do not close the work as complete while the lesson lives only in chat or in
   a one-off patch.

One-off typos and copy nits do not need a new invariant. Repeated or
release-blocking classes always do.

## Invariants

### Trust boundary and messaging

- In-page panel and picker control traffic uses a content-script
  `MessageChannel`. After bind, messages stay on the port.
- Runtime panel/picker code must not broadcast with `postMessage(..., "*")`.
- Bind tokens are registered by the content script and verified by extension
  pages through the service worker.
- `web_accessible_resources` stays limited to the panel/picker HTML, JS, CSS,
  assets, and `src/core/*.js`, with `use_dynamic_url: true`. Do not restore
  `src/popup/*`.
- Gradient CSS accepted from the picker is validated (`isSafeGradientCss`)
  before it is stored.

### Panel lifecycle and page DOM

- Prism owns only a host marked `data-prism-panel-host`. A page node that merely
  uses `id="prism-panel-host"` is never deleted or reused.
- The panel UI mounts in a closed Shadow DOM. Injected listeners are torn down
  through `AbortController` / `__prismTeardownPanel`.
- Color/font extraction, preview, and highlight skip Prism UI by the ownership
  attribute, not by a page-controlled id.

### Extraction budgets and parsing

- Font waiting is inside the extraction clock. Popup timeouts stay strictly
  above the content-script `maxMillis` budget.
- Font-face payloads have count and total-byte caps.
- Asset extraction uses `safeDecodeFragmentId`. Malformed `%` fragments must not
  abort the scan.
- SVG export/copy/download runs through the sanitizer. No raw
  `symbol.innerHTML` fallback.
- Color/font extraction walks open shadow roots. Syntax skipping matches known
  highlighter tokens, not every class containing `prism`.
- Asset scans index `<use>` hosts once, avoid `array.push(...largeList)`, and
  must not stamp permanent `data-prism-asset-id` attributes. Close still clears
  leftover stamps.

### Performance and lifecycle budgets

- Font highlight refreshes are debounced and time-budgeted, and pause while the
  document is hidden.
- Scans keep wall-clock and candidate caps. New full-DOM loops need a budget.

### Service worker, cache, and downloads

- Text clipboard writes from the in-page panel go through `copyTextToClipboard`.
  Host-page Permissions Policy can block `navigator.clipboard.writeText` in the
  cross-origin panel iframe; the helper falls back to `execCommand("copy")`.
- Generation cache entries are schema-checked, LRU/byte capped, and cleared on
  tab close or navigation.
- Runtime messages from this extension are authorized by sender role:
  extension pages vs content scripts. `sender.id` alone is not enough.
- `prism-download-bytes` rejects oversized payloads.
- A download is not marked failed only because 60s elapsed while Chrome still
  reports it in progress. Pending download IDs persist in
  `chrome.storage.session`.
- ZIP packing has per-asset, total-byte, and timeout caps. Page `blob:` URLs
  are read in the tab. Cross-world transfer uses base64, not raw
  `ArrayBuffer`.
- Restricted-page URL rules are shared by the service worker and popup,
  including `view-source:`, `file:`, `data:`, `blob:`, `chrome-untrusted://`,
  and `chrome-search://`.

### Secret scanning

- Gitleaks must keep the default ruleset. `.gitleaks.toml` extends defaults
  and must not disable detectors.
- The historical panel-session fixture UUID may be allowlisted only for
  `generic-api-key` in `tests/panelMessages.test.js` and
  `tests/messageHandler.test.js`. Do not broaden that allowlist to other
  paths, rules, or values.
- Current tests generate session fixtures with `crypto.randomUUID()`. Do not
  commit live session tokens.

### Privacy, storage, and URL allowlists

- Lightbox `img.src` accepts only `http:`, `https:`, `data:`, and `blob:`.
- Per-page preview preferences are pruned by count and age.
- ZIP/page asset fetches keep `credentials: "include"` for http(s) page URLs,
  matching `PRIVACY.md`.

### Live preview

- Preview color parsing accepts hex/rgb plus browser-normalized modern CSS
  colors. Descendant `--*` variables with inline declarations are eligible
  within the existing match budget.

## Gates

| Check | Command | Blocks when |
|-------|---------|-------------|
| Production invariants | `npm run security:invariants` | A required pattern is missing or a forbidden pattern returns |
| Unit + invariant tests | `npm test` | A regression test fails, including `tests/productionInvariants.test.js` |
| Existing security jobs | see `.github/SECURITY_GATES.md` | Permissions, deps, secrets, Semgrep, packaging |

## Residual limits

- This repo has no Chrome E2E runner. Browser-only behavior still needs the
  manual smoke list in `README.md`.
- Static invariant checks lock load-bearing patterns. They do not replace
  behavioral tests or a real review of new code paths.

## Preview, copy, and hover-tool contracts

- Gradient tile previews are rebuilt from parsed stops with percentage offsets (absolute `px` stops are rescaled; near-hard cuts between different colors are blended). Never paint the raw computed CSS on a small tile — it reads as a hard split until the picker re-serializes it.
- Data-URL SVG decoding is lenient (stray `%`, raw `<svg>` payloads); copy/export slices from the first `<svg` so comments/doctype never cause "Copy failed".
- Page byte fetches try credentials `include` first and retry once with `omit` (wildcard CORS rejects credentialed requests). Clipboard writes go through `copyTextToClipboard` (execCommand fallback). Direct `navigator.clipboard.writeText` outside that helper is forbidden. The in-page panel iframes grant `clipboard-write` before navigation. Copy failures keep extracted results visible, use the “Couldn't copy” banner, and never surface raw Clipboard DOMException text.
- Page hover tools (font inspector) hit-test with `elementsFromPoint` + coordinates (the panel backdrop swallows event targets), are rAF-throttled, abortable, use closed Shadow DOM under their own host attribute (never `data-prism-panel-host`), and are cleared from panel teardown.
