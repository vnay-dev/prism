# Release notes

## 0.10.2 — Store listing name & summary

**Date:** December 25, 2026

### Changed

- **Extension name** — now **Prism: Color Palette Extractor & Font Finder** in Chrome and on the Web Store.
- **Store summary** — “Extract any website's color palette, paste to Figma, copy CSS, find fonts, and download images & SVG icons. Runs locally.”

### Package

```bash
npm run package:store
# → dist/prism-0.10.2.zip
```

---

## 0.10.1 — Copy works when a site blocks the Clipboard API

**Date:** December 25, 2026

### Fixed

- **Copy CSS** — copying palette CSS no longer fails with a Clipboard permissions-policy error on sites that block the Clipboard API. Copy stays on the extracted palette instead of resetting the panel.
- **Copy actions** — hex, gradient CSS, font names, palette SVG, and icon SVG copy use the same fallback, so a blocked Clipboard API no longer stops those copies either.

### Package

```bash
npm run package:store
# → dist/prism-0.10.1.zip
```

---

## 0.10.0 — Font hover inspector & more reliable icon copy

**Date:** December 25, 2026

### New

- **Font hover inspector** — on the Fonts tab, hover any text on the page to highlight it and see its family, size, weight, line height, letter spacing, and color.

### Fixed

- **Gradient tiles** — tiles now show the full blend on first paint, including gradients whose stops were stored in pixels, instead of looking like hard color splits until you open the editor.
- **Copy SVG** — icon copy succeeds more often, including SVG data URLs with unescaped characters and files that start with a comment or doctype.
- **Fonts tab layout** — the font list no longer collapses when the panel is still sizing itself.

### Improved

- **Gradient editor** — named and modern CSS stop colors resolve to their real color instead of falling back to gray.

### Technical

- New modules: `src/content/inspectFontText.js`, `src/popup/clipboardText.js`.
- Page asset fetches still try cookies first, then retry once without them when a site’s CORS policy rejects credentialed requests.

### Package

```bash
npm run package:store
# → dist/prism-0.10.0.zip
```

---

## 0.9.0 — Product analytics & clearer gradient tiles

**Date:** November 30, 2026

### New

- **Product usage analytics** — Prism can send anonymous feature-usage events to Google Analytics 4 (open, extract success/failure, tabs, copy/shuffle, downloads) so we can improve reliability. No page URLs, titles, or extracted colors are included; see [PRIVACY.md](./PRIVACY.md).

### Improved

- **Gradient tiles** — overlay and hard-stop gradients preview as softer fades in the panel; copied CSS is still the page’s original gradient.
- **Live preview control** — clearer toggle and help tip for “See live changes on the page.”
- **Panel width** — in-page panel is a bit wider (420px) so palette and controls breathe more.

### Technical

- New modules: `src/core/analytics.js`, `src/core/analyticsConfig.js`; GA4 hits use `/g/collect` (no `gtag.js`, no Measurement Protocol API secret).
- Gradient helpers: `previewGradientCss` / `shouldShowGradientTile` in `curateGradients.js`.

### Package

```bash
npm run package:store
# → dist/prism-0.9.0.zip
```

---

## 0.8.3 — Store package uses manifest name

**Date:** November 24, 2026

### Fixed

- **Store ZIP name** — `npm run package:store` no longer overwrites the extension title with a hardcoded string, so the Web Store package ships as **Prism - Color Palette & Font Extractor**.

### Package

```bash
npm run package:store
# → dist/prism-0.8.3.zip
```

---

## 0.8.2 — Store listing name & summary

**Date:** November 24, 2026

### Changed

- **Extension name** — now **Prism - Color Palette & Font Extractor** in Chrome and on the Web Store.
- **Store summary** — “Extract website color palettes, find fonts, copy CSS or paste to Figma, and download images & SVG icons — all in one click.”

### Package

```bash
npm run package:store
# → dist/prism-0.8.2.zip
```

---

## 0.8.1 — Palette tooltip clearance

**Date:** November 17, 2026

### Fixed

- **Hex tooltips** — tips stay fully visible above the tile even when a row sits at the top of the scrollport; the native “Click to copy hex” browser tip is removed so only the custom hex tooltip shows.
- **View toggle overlap** — bottom clearance under the palette keeps the floating Organized/Stack control from covering the last swatch; when the list is height-capped you can scroll that tile clear.

### Package

```bash
npm run package:store
# → dist/prism-0.8.1.zip
```

---

## 0.8.0 — Figma copy, CSS export & live page preview

**Date:** November 17, 2026

### New

- **Copy color palette to Figma** — the Colors footer pastes editable SVG layers onto the Figma canvas (site brand, swatches, and gradients), replacing the old PNG clipboard image.
- **CSS export** — switch the Colors view to **CSS** to preview palette variables, then **Copy CSS** for design tokens you can drop into code.
- **Preview on page** — optional toggle paints swatch and gradient edits onto the live page so you can try changes in context before copying.
- **Gradient editor** — click a gradient tile’s edit control to adjust stops and colors in a dedicated picker.
- **Font usage roles** — Font cards show how a family is used on the page (for example H1–H3, Body, Button, Link).

### Improved

- **Color picker** — floating in-panel picker for swatch and gradient-stop edits, including a framed picker host for smoother interaction inside the panel.

### Permissions

- **`storage`** — remembers the per-page “preview on page” preference locally. Chrome may ask you to re-enable the extension after update.

### Technical

- New modules: `exportPaletteSvg.js`, `exportPaletteCss.js`, `gradientPicker.js`, `colorPickerFrame`, `previewColor.js`; gradient paint helpers extended in `paintGradient.js`.
- `chrome.storage.local` keys are scoped per page path for the preview toggle only (not generation cache).
- Security allowlist updated for `storage`.

### Package

```bash
npm run package:store
# → dist/prism-0.8.0.zip
```

---

## 0.7.2 — True font previews & small-laptop panel fit

**Date:** November 12, 2026

### Fixed

- **Font card previews** — family names render in the site’s actual typeface (including self-hosted webfonts such as Fredoka), not the panel UI font.
- **Framer / next-style placeholders** — metric stand-ins like “Inter Placeholder” are no longer listed or highlighted; Prism keeps the real design face (e.g. Inter).
- **Early webfont race** — fonts that load a moment after page open (for example on Apple Store) are waited on before sampling, so the first Fonts pass matches what the page is painting.
- **Small-laptop layout** — the panel height caps to the viewport so Shuffle / Copy stay visible; only the existing thin inner scroller moves, with no extra outer scrollbar.

### Improved

- **Font sample weight** — preview text prefers Medium (500) when the page uses it, otherwise the lightest detected weight.
- **Font regression benchmark** — lockfile now covers curated fonts on Apple Store, Toonify, and the Adya Framer portfolio alongside the existing palette sites.

### Technical

- Extraction records page `@font-face` URLs; the popup registers those faces via in-page fetch + `FontFace(ArrayBuffer)` (Google Fonts as fallback) so previews match the live page without broadening extension `font-src` to arbitrary HTTPS hosts or adding `style-src 'unsafe-inline'`.
- Preview font bytes are capped (~2 MB) so oversized `data:` harvests and page fetches cannot balloon the panel.

### Package

```bash
npm run package:store
# → dist/prism-0.7.2.zip
```

---

## 0.7.1 — Apple Store images & font highlight fixes

**Date:** November 9, 2026

### Fixed

- **Apple Store / CDN images** — product images that use format query params (no file extension in the URL) show up on the Images tab again instead of being dropped.
- **Font card highlight** — clicking a declared face like Helvetica Neue highlights matching text on the page instead of showing “No visible text found.”
- **Font copy button** — hover and press use a near-white background instead of grey.

### Package

```bash
npm run package:store
# → dist/prism-0.7.1.zip
```

---

## 0.7.0 — Site brand on palette & copy SVG icons

**Date:** November 8, 2026

### New

- **Site brand on Colors** — the page’s logo and name appear next to the Organized / Stack toggle so the palette is clearly tied to the site you’re sampling.
- **Copy SVG code** — Icons tiles show a copy control in the top-right corner; click to put the SVG markup on your clipboard and paste it into Figma, code, or design tools, with the same “Copied!” tip as color swatches.

### Improved

- **Larger color tiles** — Organized grid swatches are a bit bigger, with more space under the brand row and view toggle.
- **Left-edge copy tips** — “Copied!” on left-column color tiles stays fully visible and no longer jumps sideways after you click.

### Package

```bash
npm run package:store
# → dist/prism-0.7.0.zip
```

---

## 0.6.5 — Reliable icon ZIPs & safer panel messaging

**Date:** November 7, 2026

### Fixed

- **Icon ZIP downloads** — multi-select icon packs save correctly again instead of failing in the background download step.
- **Inline icons** — icons drawn on the page (not only linked SVG files) can be included when you download.

### Improved

- **Download button wording** — Icons still say ZIP when packing; Images no longer promise a ZIP when those files usually can’t be packed that way.

### Technical

- Service-worker downloads and panel open/drag/resize/close messages are validated more tightly (trusted sender / origin allowlists).
- Store packaging verifies the service-worker import graph inside the ZIP without relying on Linux `tar` reading ZIP files.

### Package

```bash
npm run package:store
# → dist/prism-0.6.5.zip
```

---

## 0.6.4 — Store listing copy

**Date:** November 4, 2026

### Changed

- **Store summary** — “Extract website color palettes, find fonts, and download images and icons in one click.”

### Package

```bash
npm run package:store
# → dist/prism-0.6.4.zip
```

---

## 0.6.3 — Reliable scans & font highlight polish

**Date:** November 4, 2026

### Improved

- **Heavy-page color & font scans** — sites with large hidden early DOM (consent modals, head metadata) no longer exhaust the scan budget before real page content is reached, so brand colors and typefaces surface on pages like news homepages.
- **Font highlight accuracy** — screen-reader-only and clipped text is ignored during font sampling and on-page highlight, so fallback faces that only appear on invisible chrome are not listed or “highlighted” with nothing visible.
- **Font cards** — select a card (same pink hover/select pattern as Images and Icons) to highlight that family on the page; click again to clear. No checkbox.
- **Panel contrast** — body text and light surfaces use soft ink/surface tones instead of pure black and white.

### Technical

- Per-section element budget counts only in-band visible nodes; non-visual tags and `display:none` subtrees are skipped cheaply.
- Shared visually-hidden detection (clip / clip-path / 1×1 absolute overflow) in `extractInPage.js` and `highlightFont.js`.

### Package

```bash
npm run package:store
# → dist/prism-0.6.3.zip
```

---

## 0.6.2 — Instant open & bounded scanning

**Date:** November 4, 2026

### Improved

- **Instant open** — the panel appears the moment you click Prism instead of waiting on a heavy page; a single loader with rotating, plain-language status text covers colors, fonts, images, and icons together, then reveals only the tabs that actually have results (preferring Colors first).
- **Asset tile loading** — Images and Icons tiles show a full skeleton while loading instead of a clickable/hoverable tile with a half-loaded image inside it.
- **Grid tile sizing** — swatches use a fixed 48x48 tile and spread across the full row width instead of wrapping unevenly.
- **Faster, bounded scanning** — on content-heavy pages (news homepages, social feeds) the color/font and image/icon scans now finish in a fixed, predictable time instead of running long on pages with a very large number of already-rendered elements.

### Technical

- `extractInPage.js` queries the page's elements once per scan instead of re-querying on every virtual section, so the existing time budget is spent on sampling rather than redundant DOM traversal.
- `extractAssets.js` gained a wall-clock budget and missing element caps on its `<img>`, `<picture>`, icon-link, `<object>`/`<embed>`, and `<use>` loops, which previously had no bound at all beyond output count.
- Popup-level timeouts (`FULL_SCAN_PAGE_MS`, `FULL_SCAN_ASSETS_MS`, `EXTRACTION_TIMEOUT_MS`) lowered to match, cutting the worst-case combined wait from roughly 44s to 12-14s.

### Package

```bash
npm run package:store
# → dist/prism-0.6.2.zip
```

---

## 0.6.1 — Layout polish & asset hover affordance

**Date:** October 28, 2026

### Improved

- **Layout toggle** — Organized / Stack control sits on the right of the Colors toolbar with clearer spacing.
- **Stack Gradients spacing** — more room between the color strip and the Gradients group in Stack view.
- **Asset tile hover** — Images and Icons cards show a pink glow on hover so selection feels discoverable; left-column rings stay fully visible.

### Package

```bash
npm run package:store
# → dist/prism-0.6.1.zip
```

---

## 0.6.0 — Images, icons, gradients & downloads

**Date:** October 25, 2026

### New

- **Images tab** — extract prominent page images into a curated grid; open a lightbox preview and download originals.
- **Icons tab** — surface logos and UI icons from the page, including inline SVG, with the same preview and download flow.
- **Gradients** — CSS gradients from the page appear under the color palette (Organized and Stack), with one-click CSS copy.
- **Multi-select download** — select several images or icons and download them as a ZIP.

### Improved

- **Gradient tooltips** — long CSS labels stay inside the panel on left- and right-edge tiles instead of clipping.
- **Palette export** — PNG copy keeps pace with the denser color view (gradients + layouts).

### Permissions

- **`downloads`** — saves a single asset or a ZIP of your multi-select to your Downloads folder when you choose Download. Chrome may ask you to re-enable the extension after update.

### Technical

- New asset pipeline: `extractAssets.js`, `curateImages.js` / `curateIcons.js`, `assetsView.js`, `downloadAsset.js`, `zipStore.js`, and `imageLightbox.js`.
- Gradient curation via `curateGradients.js` / `paintGradient.js`; tooltip clamp keeps overflow inside the swatches scrollport.
- Service worker download messaging; security allowlist updated for `downloads`.

### Package

```bash
npm run package:store
# → dist/prism-0.6.0.zip
```

---

## 0.5.0 — Usage labels, auto-extract & stack view

**Date:** October 21, 2026

### New

- **Usage labels** — colors are labeled by how they appear on the page (**Background**, **Text**, **Accent**), so the palette reads as a real design system instead of only semantic roles.
- **Auto-extract on open** — opening Prism on a supported page starts extraction immediately; Reset still returns to Generate and does not auto-run again until you click Extract.
- **Organized / Stack views** — toggle between the role-organized grid and a Stack layout ordered as a color-wheel progression (light→dark within each hue family, neutrals after).

### Improved

- **Background classification** — page canvases (including pure white/black) stay foundational; badge chips and accent greens no longer steal the Background category.
- **One tile per color** — the same hex is not repeated across categories; secondary uses stay on the swatch as metadata.
- **Results chrome** — swatches scroll when tall; footer CTAs stay pinned with even padding; panel height hugs content when switching tabs or views.

### Technical

- New `usageRoles.js`, `paletteViews.js`, and `generationController.js`; session cache via the service worker for same-page reopen.
- Palette safeguards retain pure `#fff`/`#000` only for foundation surfaces and text; `pageShare` gates Background labels.
- Expanded unit tests for usage roles, view layout, auto-generate/Reset/cache, and X/Reddit-like regressions.

### Package

```bash
npm run package:store
# → dist/prism-0.5.0.zip
```

---

## 0.4.1 — Store listing name & summary

**Date:** September 19, 2026

### Changed

- **Extension name** — now **Prism - Website Color & Font Extractor** in Chrome and on the Web Store.
- **Store summary** — “Extract website color palettes, find fonts, and download images and icons in one click.”

### Package

```bash
npm run package:store
# → dist/prism-0.4.1.zip
```

---

## 0.4.0 — In-place editing & primary guarantee

**Date:** July 12, 2026

### New

- **In-place color editing** — the swatch morphs into the picker; **Apply color** commits the change, dismissing without Apply restores the previous hex.
- **HEX / RGB / HSL formats** — cycle the value format in the picker dock with a chevron carousel.

### Improved

- **Primary tile guaranteed** — palettes keep a primary hero swatch whenever the page has usable color (including soft pastels and utility-only chromatics); gray-heavy pages still get a primary slot.
- **Shuffle uses real site colors only** — no invented darker/lighter shades; alternates come from colors actually sampled on the page.
- **Near-white swatches** — light tiles get a subtle edge so they stay visible on the panel.
- **Panel height** — resizes instantly when switching tabs or opening the picker (no height tween).
- **Copy CTA** — label stays correct when moving between Color palette and Font families.

### Technical

- `hasVisibleChroma` / `ensurePrimaryRole` in `assignRoles.js`; soft-tint and utility seeding in `scoreAndCluster.js`.
- Color picker FLIP morph, Apply/discard baseline, and format carousel in `colorPicker.js` / `App.js`.
- Expanded palette tests for primary guarantee, soft pastels, and gray-only primary.

### Package

```bash
npm run package:store
# → dist/prism-0.4.0.zip
```

---

## 0.3.0 — Palette shuffle & color editing


**Date:** July 11, 2026

### New

- **Shuffle** — after extracting a palette, generate alternate combinations from the same page (website colors and darker/lighter shades) without re-scanning.
- **Edit any swatch** — pencil on each tile opens a minimal color picker (hue, saturation, eyedropper, hex). Edited colors stay locked and seed later shuffles.
- **Hex tooltips** — hover a swatch for a compact hex label; no hex text clutter inside the tiles.

### Improved

- **No pure black or white** in curated palettes — `#000000` / `#ffffff` are excluded as they add little design value.
- **Color palette controls** — Reset sits above the swatches; Shuffle shares the footer with Copy.

### Technical

- Seeded shuffle path in `scoreAndCluster.js` (`seed`, `avoidHexes`, shade variants via `colorLab.js`).
- New `src/popup/colorPicker.js` — custom HSV picker with Material Symbols chrome.
- Expanded palette unit tests for shuffle determinism, shade helpers, and black/white exclusion.

### Package

```bash
npm run package:store
# → dist/prism-0.3.0.zip
```

---

## 0.2.2 — On-page font highlighting

**Date:** June 20, 2026

### New

- **Font highlighting on the page** — select a family in the **Font families** tab to highlight every visible run of text that uses it, directly on the live page. Matches in the viewport appear first and more reveal as you scroll; the highlight clears when you deselect or close the panel.

### Improved

- **Palette image export** — the copied PNG now includes the site's logo and name as a header, renders at 4× (retina) resolution, and mirrors the on-screen bento layout exactly so the image matches what you see.
- **Panel motion** — the panel opens and resizes with a smooth height animation that respects `prefers-reduced-motion`.
- **Copy feedback** — the color copy button now reads **Copy to clipboard** and confirms with **Copied! Paste in Figma**.
- **Dev build clarity** — unpacked development builds show a red **DEV** badge on the toolbar icon.

### Technical

- New `src/content/highlightFont.js` — CSS Highlight API with a span-wrap fallback for older engines.
- New shared `src/popup/paletteLayout.js` — single source of bento geometry used by both the popup and the PNG export.
- New release workflow: `bump-extension-version` skill, `scripts/sync-version.mjs`, and a blocking `pre-push` hook auto-installed via `npm prepare`.

### Package

```bash
npm run package:store
# → dist/prism-0.2.2.zip
```

---

## 0.2.1 — Rename to Prism

**Date:** June 2026

### Changed

- Extension name is now **Prism** everywhere (store listing, toolbar, panel, privacy policy).
- Store package output: `dist/prism-0.2.1.zip`

---

## 0.2.0 — Font families

**Date:** June 2026

### New

- **Font families tab** — extract typography from the current page alongside the existing color palette flow.
- **Font curation** — ranks families by visible usage (area, importance, headings, content zone) and surfaces meaningful CSS weights (400, 500, 600, …).
- **Per-family copy** — copy icon on each font card writes the family name to the clipboard.
- **Separate tab flows** — Color palette and Font families each have their own extract, loading, results, and reset actions.
- **Tabbed panel UI** — sliding tab indicator, aligned labels (**Color palette** / **Font families**), and mode-specific intro copy (“used on this webpage”).

### Improved

- Loader centered consistently on both tabs (spinner + status text).
- Privacy policy and README updated for typography sampling and clipboard use.
- Removed legacy `extractPalette.js` and ad-hoc diagnostic scripts from the repo.

### Technical

- New modules: `src/core/curateFonts.js`, `src/core/fontUtils.js`
- Font sampling added to `src/content/extractInPage.js`
- New test suite: `tests/fonts.test.js` (31 total tests passing)
- Color benchmark lockfile unchanged — regression still covers 9 reference sites

### Package

```bash
npm run package:store
# → dist/prism-0.2.0.zip
```

---

## 0.1.0 — Initial release

**Date:** May 2026

### New

- **Color palette extraction** — full-page virtual section scan with importance weighting on rendered DOM colors.
- **8-color curated palette** — semantic roles (foundation, primary, secondary, accent, neutral) with bento-style preview.
- **Copy palette PNG** — paste the palette image into Figma or other design tools.
- **In-page panel** — iframe panel injected on the active tab; guidance popup on restricted URLs (`chrome://`, New Tab, etc.).
- **Chrome Web Store packaging** — `npm run package:store` builds a runtime-only ZIP.
- **Privacy policy** — [PRIVACY.md](./PRIVACY.md) for store listing.

### Permissions

- `activeTab`, `scripting`, `clipboardWrite` — no broad host permissions, no `downloads`.

### Technical

- Core pipeline: `extractInPage.js` → `scoreAndCluster.js` → `assignRoles.js`
- Frozen 9-site color benchmark (`benchmark/lockfile.json`, `tests/benchmark.test.js`)
