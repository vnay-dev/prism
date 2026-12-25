# Prism — Architecture

Prism is a Chrome extension that extracts **design-system colors**, **typography**, **images**, and **icons** from live web pages.

- **Colors** — an 8-color palette with semantic roles (foundation, primary, secondary, accent, neutral) and **usage labels** (Background, Text, Accent) derived from rendered DOM colors, not CSS variables alone, plus curated **CSS gradients**.
- **Fonts** — ranked font families with meaningful CSS weights, derived from computed styles on visible text.
- **Images / Icons** — curated page assets (raster URLs and inline SVG) with lightbox preview and download / ZIP.

The panel has four tabs (**Color palette** / **Font families** / **Images** / **Icons**). Each tab runs an in-page scan but curates a different slice of the extraction output. Color results support **Organized**, **Stack**, and **CSS** views plus optional live page preview; extraction auto-starts on first open of a supported page.

### Color pipeline

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         extractInPage.js (content script)               │
│  Virtual section scan → classify source/zone → emit samples[]           │
│                      + fontSamples[] + fontTokens[]                     │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ samples[]
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         scoreAndCluster.js                              │
│  Split neutral/chromatic → LAB cluster → score → buildPalette (8)      │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ curated.selected[]
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         assignRoles.js                                  │
│  foundation · primary · secondary · accent · neutral                     │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ swatches[8]
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         usageRoles.js                                   │
│  Background · Text · Accent (+ pageShare gates, one tile per hex)      │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ role sections
                                    ▼
              Color tab (Organized / Stack / CSS + Gradients) / Figma SVG + CSS export
```

### Font pipeline

```
extractInPage.js  →  fontSamples[] + fontTokens[] + fontFaces[]
        │
        ▼
curateFonts.js    →  aggregate by family · score weights · filter noise / placeholders
        │
        ▼
Popup (Font families tab)  →  live typeface preview (fontPreview.js) · highlight · weights · copy
```

### Asset pipeline

```
extractAssets.js  →  image + icon candidates (URLs, inline SVG, dimensions, area)
        │
        ├── curateImages.js  →  ranked raster/page images
        └── curateIcons.js   →  ranked icons / logos (incl. inline SVG)
                │
                ▼
Popup (Images / Icons tabs)  →  grid · lightbox · download / multi-select ZIP
```

`extractAssets.js` is bounded by a candidate cap (`maxCandidates`, default 400), per-category element-visited caps
(e.g. `maxImageScan`, `maxUseScan`), and a wall-clock budget (`maxMillis`, default 4s) checked across every
collection loop — so a page with an unusually large number of already-rendered `<img>`/`<use>`/background-image
elements can't make the scan run long.

### Trust, lifecycle, and review contracts

The in-page panel is an extension iframe hosted by a content script, not a trusted child of the website.
Control traffic uses a content-script `MessageChannel` plus a service-worker bind token. The panel host is
owned through `data-prism-panel-host` and closed Shadow DOM. The iframe delegates `clipboard-write`; text
copy still goes through `copyTextToClipboard` because a host page Permissions Policy can block the
Clipboard API. Extraction, cache, highlight, ZIP, and download paths stay bounded and cleaned up. The
durable list of these contracts, and the rule that review fixes must update gates, is
[`QUALITY.md`](./QUALITY.md). CI enforces the load-bearing patterns with `npm run security:invariants`.

### Gradient pipeline

```
extractInPage.js (background-image layers)  →  gradient candidates
        │
        ▼
curateGradients.js (+ paintGradient.js)  →  distinct multi-stop CSS gradients
        │
        ▼
Color tab (Gradients section)  →  tiles (previewGradientCss) · edit · copy CSS · optional live page preview
```

---

## Module map

| Module | Responsibility |
|--------|----------------|
| `src/content/extractInPage.js` | Full-page virtual section scan, area measurement, color + font + gradient sampling |
| `src/content/extractAssets.js` | Page image/icon candidate collection (URLs, inline SVG, geometry) |
| `src/content/highlightFont.js` | On-page highlighting of text matching a selected font family (CSS Highlight API all-matches + mutation refresh, span-wrap fallback) |
| `src/content/inspectFontText.js` | Fonts-tab hover inspector: highlight the text under the pointer and show family, size, weight, line height, letter spacing, and color |
| `src/content/previewColor.js` | On-demand live page paint for swatch/gradient edits while preview is armed |
| `src/content/imageLightbox.js` | Full-page lightbox for previewing a selected image/icon |
| `src/popup/paletteLayout.js` | Shared bento geometry used by the popup render and Figma SVG export (incl. gradient rows) |
| `src/popup/paletteViews.js` | Organized vs Stack layout modes and hue-family stack ordering |
| `src/popup/generationController.js` | Auto-extract on open, Reset/dismissed state, in-flight dedupe (colors/fonts/assets) |
| `src/popup/assetsView.js` | Images/Icons grid rendering, selection, and download feedback |
| `src/popup/downloadAsset.js` | Single-asset and multi-select ZIP download via the service worker |
| `src/popup/exportPaletteSvg.js` | Palette SVG clipboard export for Figma editable layers |
| `src/popup/exportPaletteCss.js` | Palette CSS variables preview + clipboard export |
| `src/popup/clipboardText.js` | Shared text clipboard helper with Permissions Policy / focus fallback |
| `src/popup/gradientPicker.js` | In-panel gradient stop/color editor |
| `src/popup/colorPickerFrame.html` / `colorPickerFrame.js` | Framed host for the floating color picker inside the panel |
| `src/core/sourceClassification.js` | Source categories, weights, product demo detection, utility classification, scoring (test helper `classifySourceFromSignals`; live classifier lives in `extractInPage.js`) |
| `src/core/curateFonts.js` | Font family curation, weight significance filtering, and usage-role labels |
| `src/core/curateGradients.js` | CSS gradient curation (area, distinct stops, cap) plus tile-only preview helpers (`previewGradientCss`, `shouldShowGradientTile`) |
| `src/core/analytics.js` / `analyticsConfig.js` | GA4 product-usage events via `/g/collect` (allowlisted params; no page URLs or extracted content) |
| `src/core/curateImages.js` / `curateIcons.js` | Image and icon candidate ranking / filtering |
| `src/core/paintGradient.js` | Gradient CSS parsing helpers for curation, editing, and preview |
| `src/core/assetUtils.js` | Shared asset URL/filename helpers |
| `src/core/inlineSvg.js` | Inline SVG normalization for icon download/preview |
| `src/core/zipStore.js` | Client-side ZIP packing for multi-select downloads |
| `src/core/fontUtils.js` | Font weight snapping, emoji/placeholder filtering, stack resolve/match |
| `src/popup/fontPreview.js` | Register page `@font-face` bytes via FontFace(ArrayBuffer) (or Google Fonts fallback) so font cards paint the real typeface |
| `src/core/scoreAndCluster.js` | LAB clustering, palette curation, quality adjustment |
| `src/core/assignRoles.js` | Semantic role assignment on curated colors |
| `src/core/usageRoles.js` | Usage labels (Background / Text / Accent) from sample roles and pageShare |
| `src/core/paletteSafeguards.js` | Foundation surface filter, browser link exclusion, legacy sample inference |
| `src/core/colorLab.js` | RGB ↔ HSL ↔ LAB, Delta-E |
| `benchmark/benchmark-lib.mjs` | Frozen 11-site color+font regression baseline |
| `benchmark/lockfile.json` | Canonical palettes and scores |
| `benchmark/extractions/*.json` | Cached page extractions (input fixtures) |
| `benchmark/generate-lockfile.mjs` | Regenerates lockfile from extractions + algorithm |

---

## 1. Extraction pipeline

**Entry point:** `window.__prismExtractPalette()` in `extractInPage.js`

### 1.1 Page traversal

- Maps the document in viewport-sized **virtual sections** (no page scroll; max 25 sections, ~6s budget)
- At each section, samples up to 1,800 **in-band visible** DOM nodes (the budget does not count
  hidden / off-band / non-visual tags such as `<head>` chrome or `display:none` consent modals)
- Each pass is a **section** (`section-0`, `section-1`, …)
- `document.querySelectorAll("*")` is queried once per scan (not per section) — content-heavy pages (news
  homepages, social feeds) don't pay for a full-tree re-query 25 times over
- Visually-hidden / clipped / 1×1 screen-reader-only nodes are skipped so they don't invent colors or fonts

### 1.2 Color properties sampled

For each element, reads computed styles for:

| CSS property | Area type | Context |
|--------------|-----------|---------|
| `background-color` | element bounding box | `surface` |
| `color` | text glyph boxes (range rects) | `text` / `link` |
| `border-top-color` | border strip area | `border` |
| `fill` | SVG bounding box (capped) | `icon` |
| `stroke` | SVG bounding box (capped) | `icon` |

Syntax-highlighted code (`pre`, `code`, `.hljs`) skips text/fill/stroke colors.

### 1.3 Area measurement

Area drives clustering weight and foundation selection. Rules differ by property:

- **Background:** `width × height` of element rect
- **Text:** sum of `Range.getClientRects()` areas, with font-size fallback
- **Border:** sum of border-width × edge lengths
- **SVG fill/stroke:** capped at `min(rawArea, max(2500, viewport × 1.5%))` **per emitted sample**. The cap uses the root SVG’s bounding box. Multiple painted descendants (paths, circles, etc.) may each emit a sample that contributes that same capped root area, so SVG-heavy markup can still accumulate cluster area. Foundation-role selection ignores SVG paint via the foundation surface filter (see §7.2 and §13).

Each sample records `areaSourceType`: `Background`, `Text`, `Border`, `SVG Fill`, `SVG Stroke`.

### 1.4 Sample record

Each extracted color becomes a **sample**:

```js
{
  hex, rgb, hsl,
  area,                    // px² contribution
  areaSourceType,          // Background | Text | Border | SVG Fill | SVG Stroke
  importance,              // rawImportance × brandWeight
  rawImportance,             // semantic signal 3–100
  brandWeight,               // SOURCE_WEIGHT for sourceCategory
  sourceCategory,            // e.g. hero_cta, navigation, demo_illustration
  contentZone,               // website_chrome | product_demo | page_content
  sectionId,
  context,                   // surface | button | link | icon | heading | text | border
  contrast                   // Delta-E vs parent background, normalized
}
```

Samples are deduplicated per section by element position + context + hex.

### 1.5 Importance scoring (extraction)

`rawImportance` reflects DOM semantics and content zone:

| Signal | rawImportance |
|--------|---------------|
| Product demo zone | 3 (capped) |
| Website chrome hero H1/H2 or large button | 100 |
| Chrome CTA button (signup keywords) | 90 |
| Chrome button | 60 |
| Page content button | 40 |
| Chrome nav/header link | 70 / 60 |
| Card/feature context | 30 |
| Body text (P, H3–H6, LI, TD) | 10 |
| Default | 3 |

Final sample importance: `rawImportance × SOURCE_WEIGHT[sourceCategory]`.

### 1.6 Font sampling

Alongside color samples, each text-bearing element may emit a **font sample**:

```js
{
  family,              // resolved primary face from font-family stack
  stack,               // raw computed font-family
  fontSize, weight,    // normalized weight (400, 500, 600, …)
  textLength,
  headingLevel,        // 1–6 for H1–H6, else null
  viewportVisible,
  contentZone,
  sectionId,
  importance,          // same zone/source weighting as colors
  sourceCategory,
  context              // heading | button | link | text | …
}
```

**CSS token hints:** `collectFontTokens()` reads `--font-family`, `--font-sans`, `--font-body`, etc. from `:root` to boost families declared in design tokens.

**`@font-face` harvest:** `collectFontFaces()` records family / weight / `src` URLs for detected families so the popup can fetch those files in-page and register them with `FontFace(ArrayBuffer)` for card previews. Oversized `data:` URLs are skipped; only `http:`/`https:` network URLs are kept.

**Metric placeholders:** faces ending in `Placeholder` or `Fallback` (Framer / next-style size-adjust stand-ins) are skipped when resolving and curating the design face.

Font samples require measurable visible text area and skip visually-hidden / clipped nodes (so
body fallbacks used only on screen-reader chrome do not enter the curated set). Deduplicated per
section by element geometry + family. Extraction briefly waits on `document.fonts.load` for stacks used on the page so lazy webfonts are available on the first pass.

### 1.7 Extraction output

```js
{
  samples, fontSamples, fontTokens, fontFaces,
  gradients,                 // CSS gradient candidates from background-image layers
  sectionCount, sections,
  sampledElements,
  areaContributions
}
```

Colour and font extraction walk the light DOM only (no `shadowRoot` traversal). Asset extraction may walk open shadow trees via `queryAllDeep` in `extractAssets.js` — coverage therefore differs by extraction type (see §13).

---

## 2. Source classification

**Live classifier:** embedded `classifySource` in `extractInPage.js` (authoritative for page extraction).  
**Test helper:** `classifySourceFromSignals` in `sourceClassification.js` approximates the live rules for unit tests but is not a byte-for-byte mirror (injection is a classic script and cannot import the ES module).

Every sample receives a `sourceCategory` from DOM signals: tag, class, id, aria-label, role, context, content zone, hero/nav/footer placement.

### 2.1 Source categories and weights

Categories are ranked by `SOURCE_WEIGHT` (1–10). Higher weight = stronger brand signal.

| Tier | Categories | Weight |
|------|------------|--------|
| Hero / CTA | `hero_cta`, `primary_button` | 10, 9 |
| Navigation / surfaces | `navigation`, `global_background`, `hero_background`, `logo` | 8 |
| Layout | `repeated_section_bg`, `major_container` | 7, 6 |
| Content | `illustration`, `card` | 5, 4 |
| Promo / dynamic | `promo_content`, `blog_card`, `marketing_banner`, `dynamic_content` | 2 |
| Utility / status | `success_state`, `warning_state`, `error_state`, `alert`, `notification`, `status_chip`, `chart`, `syntax_highlight` | 0.5–1 |
| Product demo | `demo_navigation`, `demo_sidebar`, `demo_status`, `demo_illustration` | 1–2 |
| Default | `default` | 3 |

Classification uses pattern matching on class/id/aria text for status badges, charts, promos, logos, and surface containers.

---

## 3. Product demo detection

Product demo detection separates **marketing chrome** from **embedded product UI** (screenshots, mock app shells, kanban boards).

### 3.1 Content zones

Three zones are assigned per element via `detectContentZone()`:

```
product_demo     ← inside PRODUCT_DEMO_SELECTOR
website_chrome   ← header, nav, footer, hero (outside demo)
page_content     ← everything else
```

### 3.2 Demo DOM selectors

Elements matching any of these selectors (via `el.closest()`) are in `product_demo`:

- Class patterns: `IssueView`, `Sidebar_sidebar`, `mock`, `preview`, `screenshot`, `product-demo`, `browser-window`, `device-frame`, `kanban`, `chatBox`, `agentChart`, …
- Full list: `PRODUCT_DEMO_SELECTOR` in `sourceClassification.js`

### 3.3 Demo source remapping

Inside `product_demo`, sources are remapped to demo categories:

| DOM signal | sourceCategory |
|------------|----------------|
| Nav / sidebar in demo | `demo_navigation`, `demo_sidebar` |
| Status badge/chip in demo | `demo_status` |
| SVG / icon / surface in demo | `demo_illustration` |

Demo samples receive `rawImportance = 3` regardless of element type.

### 3.4 Effect on downstream stages

- Demo sources participate in utility classification through the **occurrence** rule (≥ 60% of cluster samples) — see §5.1. `demo_illustration` is counted there even though it is not in `UTILITY_SOURCES`.
- Demo colors still contribute to palette discovery via clustering area
- Demo importance is capped at extraction; no separate demo weight multiplier in curation
- Heavy demo pages (e.g. Linear ~51% demo samples) can skew chromatic ranking if brand evidence is weak

---

## 4. Clustering

**Module:** `scoreAndCluster.js`

### 4.1 Neutral / chromatic split

Samples split by `isNeutralHsl(hsl)` — low saturation or very high/low lightness. Soft pastels and deep brand darks stay in the neutral pool for clustering, but `hasVisibleChroma` (saturation > 18) can still promote them to primary.

### 4.2 LAB merge clustering

| Pool | Merge threshold | Constant |
|------|-----------------|----------|
| Neutrals | ΔE < 5 | `NEUTRAL_MERGE_DE` |
| Chromatics | ΔE < 8 | `CHROMA_MERGE_DE` |

Colors are converted to CIE LAB (`colorLab.js`). Each sample merges into the nearest cluster within threshold, or starts a new cluster.

### 4.3 Cluster aggregation

Per cluster, the pipeline tracks:

- `totalArea`, `occurrences`, `sectionIds`, `contexts`
- `sourceCounts` — histogram of sourceCategory
- `brandWeightedImportance` — sum of sample importance
- `hasHero`, `hasCta`, `hasNav` — boolean brand-context flags
- `foundationArea` — area from background surface samples only (see Safeguards)
- `foundationSurfaceByHex` — per-hex area within cluster for foundation display
- **Representative hex** — sample with peak `importance` in cluster

### 4.4 Hue-family deduplication

After clustering, chromatic clusters are deduplicated by **30° hue bucket** (`floor(h / 30)`). Only the highest `designSystemScore` color per bucket survives into `chromaDeduped`.

---

## 5. Utility classification

**Module:** `sourceClassification.js` — `classifyClusterUtility()`

Utility colors (status badges, charts, demo UI accents) are excluded from brand chromatic selection.

### 5.1 Two independent utility rules

A cluster is utility if **either** rule matches (unless brand-evidence override in §5.2 applies):

| Rule | Formula | What counts |
|------|---------|-------------|
| **Weighted ratio** | `utilityRatio >= 0.55` | Sources in `UTILITY_SOURCES` only, weighted by `SOURCE_WEIGHT`. Computed by `computeWeightedUtilityRatio` / `finalizeCluster`. |
| **Occurrence** | utility-or-demo sample count / cluster samples `>= 0.6` | `UTILITY_SOURCES` **or** `DEMO_SOURCES` (so **`demo_illustration` is included here**) |

`UTILITY_SOURCES` today: `success_state`, `warning_state`, `error_state`, `alert`, `notification`, `status_chip`, `chart`, `syntax_highlight`, plus `demo_navigation`, `demo_sidebar`, `demo_status`.  
`DEMO_SOURCES` adds `demo_illustration` (demo-only — affects the occurrence rule, **not** the weighted ratio).

These rules are intentionally separate: a cluster that is mostly `demo_illustration` can become utility via occurrence without pushing `utilityRatio` above 0.55.

### 5.2 Brand evidence override

A cluster is **never** classified as utility if it has strong brand evidence:

| Override condition | Field |
|--------------------|-------|
| Hero context | `hasHero` (hero_background or hero_cta sources) |
| Navigation context | `hasNav` |
| Logo present | `sourceCounts.logo > 0` |
| High brand confidence | `brandConfidence > 0.15` |

This prevents genuine brand colors (e.g. Linear `#5e6ad2` with `hero_background`) from being removed when mixed with demo_illustration samples.

Utility clusters are filtered out of `brandChromas` in `buildPalette()` but may appear as accent via `pickUtilityAccent()`.

---

## 6. Scoring

Two scores are computed per cluster in `finalizeCluster()`:

### 6.1 brandConfidence

Measures how strongly a cluster appears in brand-significant contexts:

```
brandConfidence =
  hasHero  × 0.25 +
  hasCta   × 0.25 +
  hasNav   × 0.20 +
  sectionCoverage × 0.20 +
  contextDiversity × 0.10
```

Range: 0–1+. Higher = more likely a deliberate brand color.

### 6.2 designSystemScore

Measures overall palette fitness:

```
designSystemScore =
  (confidence × 0.45 +
   brandSignal × 0.35 +
   sectionCoverage × 0.12 +
   area × 0.08)
  × utilityPenalty
```

Where:

- `brandSignal` = cluster importance / max cluster importance
- `area` = cluster area / max cluster area
- `utilityPenalty` = 0.15 if utility, 0.5 if utilityRatio > 0.35, else 1.0

Scores are normalized against page-wide maxima computed once per curation pass.

---

## 7. Palette curation

**Module:** `scoreAndCluster.js` — `buildPalette()` + `qualityAdjust()`

### 7.1 Selection order (8 slots)

```
1. Primary     ← best chromaDeduped with brandConfidence ≥ 0.15, else first
2. Secondary   ← up to 2 more from chromaDeduped
3. Accent      ← CTA/button chromatic, or brandConfidence ≥ 0.2
4. Neutral     ← up to 4 neutrals by area share
5. Fill pool   ← remaining slots from scored pool until 8
```

`chromaDeduped` = hue-deduplicated, browser-link-stripped brand chromatics.

### 7.2 Safeguards (`paletteSafeguards.js` + `colorLab.js`)

Applied during curation and role assignment:

| Safeguard | Purpose |
|-----------|---------|
| **Foundation surface filter** | Foundation area from `global_background`, `hero_background`, `repeated_section_bg`, `major_container` with `areaSourceType = Background` only |
| **Foundation surface hex** | When neutral clusters merge near-black colors, display the dominant *surface* hex, not the merged cluster label |
| **Browser link exclusion** | `#0000ee` / `#0000ff` stripped from chromatic selection unless explicit brand evidence (hero, CTA, logo sources) |
| **Pure black / white filter** | Literal `#000000` / `#ffffff` dropped before clustering **unless** they paint a foundation surface (`contributesFoundationArea`) or text/heading (`shouldKeepSample`). Decorative SVG / border blacks are removed; page canvas and body text blacks/whites are kept. |
| **Legacy sample inference** | Test fixtures without sourceCategory get inferred fields for backward compatibility |

### 7.3 Shuffle curation

`curatePalette(extraction, { seed, avoidHexes })` enables alternate palettes without re-extracting:

- Seeded PRNG varies role picks among top-ranked candidates
- Optional `avoidHexes` prefers colors not already on screen
- Display hexes rotate among real sampled cluster members only (no invented lighter/darker shades)
- Edited/locked swatches in the popup are re-injected as high-weight samples so later shuffles build around them
- When no mid-tone brand chroma survives, a utility or soft-tint neutral with visible saturation can still seed primary

### 7.4 Quality adjustment

Post-selection cleanup:

- Keep at most one utility color in palette
- Demote utility colors assigned as primary → accent
- Ensure accent slot filled when chromatics exist
- Rebalance if no brand chromatics survived selection

---

## 8. Role assignment

**Module:** `assignRoles.js`

Maps curated 8-color output to semantic roles for display and export.

### 8.1 Foundation

Selected from neutral pool using **foundation area share** (not total area):

- `foundationAreaShare >= 0.30`
- Present in ≥ 50% of page sections (minimum 2)
- Uses `foundationSurfaceHex` when available

### 8.2 Primary / secondary / accent

| Role | Selection rule |
|------|----------------|
| **Primary** | Highest `brandConfidence` among mid-tone non-utility chromatics (browser links stripped); soft pastels / deep darks (`hasVisibleChroma`) fill primary when no mid-tone brand exists; gray-only pages still promote a non-foundation swatch so a primary tile always appears |
| **Secondary** | Next 2 brand chromatics by brandConfidence |
| **Accent** | Curator accent hint, or chromatic with CTA context / brandConfidence ≥ 0.2; utility accent as fallback |
| **Neutral** | Up to 4 remaining neutrals by designSystemScore |

Utility colors cannot hold primary or secondary — demoted to accent, except utility may remain primary when it is the only chromatic on the page.

Browser default link colors demoted from primary/secondary/accent → neutral (unless that would remove the only primary).

`ensurePrimaryRole` runs after assignment and injects a page chromatic from `allChromas` / soft neutrals when the shortlist still lacks primary.

### 8.3 Output

```js
{
  swatches: [{ hex, role, score, brandConfidence, hsl, areaShare, isUtility, source }],
  paletteMode: "brand" | "foundation",
  sectionCount,
  sampledElements
}
```

`paletteMode = "brand"` when a chromatic primary exists.

---

## 8b. Usage roles

**Module:** `usageRoles.js`

Maps each swatch to how it is used on the page for display grouping:

| Label | Typical evidence |
|-------|------------------|
| **Background** | Large foundation / canvas surfaces (`pageShare` ≥ ~5%); pure white/black kept only for foundation surfaces |
| **Text** | Text paint samples; pure black/white retained for text |
| **Accent** | Brand / CTA / secondary chromatics and badge chips |

Each hex appears once (primary usage wins); secondary uses stay as metadata on the tile. Badge and chip backgrounds are not promoted to Background.

---

## 9. Font curation

**Module:** `curateFonts.js` (helpers in `fontUtils.js`)

Runs in the extension popup when the user extracts on the **Font families** tab. Input: `fontSamples[]` and `fontTokens[]` from extraction.

### 9.1 Aggregation

- Groups samples by resolved **family** name (first non-generic face in the stack)
- Sums a **sample score** per family using area, importance, content zone, heading level, font size, and visibility
- Tracks per-family **weight buckets** with frequency, heading prominence, and section spread

### 9.2 Weight filtering (`fontUtils.js`)

- **Snap** computed weights to standard CSS values (100–900)
- Drop insignificant outlier weights (e.g. 401, 437) unless they have enough supporting text area
- Filter **emoji fonts** (`Apple Color Emoji`, `Segoe UI Emoji`, …), **metric placeholders** (`Inter Placeholder`, `Fredoka Fallback`, …), and deprioritize generic **system fallbacks**

### 9.3 Family selection

Up to **six** distinct families (`MAX_FONTS`):

1. Primary — strongest heading/hero signal
2. Secondary — dominant body text face
3. Tertiary — nav/UI chrome face (when distinct)
4. Supporting — any remaining significant families (e.g. mono/code or a second display face), filled by score until the cap

CSS custom-property **token hints** can fill remaining slots when samples under-represent a declared token family.

### 9.4 Popup output

Each family card shows:

- Family name (rendered in the extracted typeface when the face can be loaded into the panel)
- `Weights: 400, 500, 600` — comma-separated list of meaningful weights
- Usage role chips when detected (H1–H6 ranges, Body, Button, Link)
- Copy icon — writes the family name to the clipboard
- Card select — click the card (same hover/select chrome as Images/Icons) to inject `highlightFont.js` and highlight **all current matching text** on the page (not viewport-only); scroll/resize and (Highlight API path) DOM mutations refresh for lazy-loaded or virtualized text; ignores visually-hidden text; click again or close the panel to clear
- Hover inspect — while Fonts results are visible, `inspectFontText.js` hit-tests the text under the pointer (the panel backdrop swallows event targets, so lookup uses coordinates and `elementsFromPoint`), paints the same pink highlight, and shows a local tooltip. The session is rAF-throttled, abortable, and cleared when leaving Fonts, reloading, or closing the panel.

Figma SVG / CSS export includes **colors (and gradients) only**; typography is clipboard-only per family.

---

## 10. Benchmark system

The extraction algorithm is **frozen** behind an 11-site regression benchmark (palette + curated fonts).

### 10.1 Reference sites

Linear, Stripe, Spotify, Vercel, Notion, Framer, Apple, Netflix, Slack

### 10.2 Artifacts

| File | Contents |
|------|----------|
| `benchmark/lockfile.json` | Frozen palettes, roles, scores (brandAccuracy, designerUsefulness) |
| `benchmark/extractions/*.json` | Cached raw extractions (input fixtures) |
| `benchmark/benchmark-lib.mjs` | Shared run, score, compare logic |
| `benchmark/generate-lockfile.mjs` | Regenerates lockfile from extractions + algorithm |
| `tests/benchmark.test.js` | Automated regression test |

**Current baseline averages:** brand accuracy **8.6/10**, designer usefulness **8.3/10**

### 10.3 Benchmark scoring

Per-site scores (0–10) computed against known brand reference colors:

- **brandAccuracy** — foundation match, primary match, browser-link penalty
- **designerUsefulness** — chromatic primary present, palette completeness, foundation present

### 10.4 Regression workflow

```bash
npm test                 # All tests including benchmark
npm run security:invariants  # Review-hardened production contracts
npm run test:benchmark   # Benchmark only
npm run benchmark:lock   # Regenerate lockfile (intentional changes only)
```

Before merge, the benchmark test reports:

```
Improved:   sites with score increases vs lockfile
Unchanged:  exact palette match (required for no-op changes)
Regressed:  test FAIL — score drop or unintended palette drift
```

Regressions block merge unless the lockfile is deliberately regenerated.

### 10.5 Updating the baseline

When algorithm changes are intentional and validated:

1. Run `npm run benchmark:lock`
2. Commit updated `benchmark/lockfile.json` with the algorithm change
3. Document what improved and what trade-offs were accepted

---

## 11. Data flow summary

```
DOM element
  → contentZone (website_chrome | product_demo | page_content)
  → sourceCategory (hero_cta | navigation | demo_illustration | …)
  → sample { hex, area, areaSourceType, importance, contentZone }
  → LAB cluster { totalArea, sourceCounts, hasHero, isUtility, … }
  → scores { brandConfidence, designSystemScore }
  → curated palette [8 colors with roleHints]
  → assigned roles { foundation, primary, secondary, accent, neutral }
  → benchmark lockfile comparison (colors only)

fontSamples[] + fontTokens[]
  → curateFonts → ranked families + weight labels
  → Font families tab + clipboard copy

gradient candidates
  → curateGradients → Color tab Gradients section

asset candidates
  → curateImages / curateIcons → Images / Icons tabs + download / ZIP
```

---

## 12. Extension integration

| Component | Role |
|-----------|------|
| `src/content/extractInPage.js` | Injected into page tab; returns raw extraction JSON (colors + fonts + gradients) |
| `src/content/extractAssets.js` | Injected for Images/Icons; returns image/icon candidates |
| `src/core/scoreAndCluster.js` | `curatePalette(extraction, options?)` → curated colors (optional shuffle seed) |
| `src/core/assignRoles.js` | `assignRoles(curated)` → final swatches |
| `src/core/usageRoles.js` | `buildRoleSections(swatches, samples)` → usage-labeled sections |
| `src/core/curateFonts.js` | `curateFonts(extraction)` → ranked families + weights |
| `src/core/curateGradients.js` | `curateGradients(extraction)` → CSS gradient tiles |
| `src/core/curateImages.js` / `curateIcons.js` | Ranked assets for Images / Icons tabs |
| `src/popup/App.js` | Tabbed UI — auto-extract, Organized/Stack/CSS, gradients, shuffle, edit/lock, page preview, Figma/CSS copy, fonts, assets |
| `src/popup/generationController.js` | Per-page auto-generate / Reset / in-flight guards |
| `src/popup/paletteViews.js` | View mode helpers and stack sort order |
| `src/popup/colorPicker.js` | Custom HSV color picker for swatch editing |
| `src/popup/gradientPicker.js` | Gradient stop editor used from the Colors tab |
| `src/popup/exportPaletteSvg.js` | Palette SVG clipboard export for Figma (color tab) |
| `src/popup/exportPaletteCss.js` | Palette CSS variables preview + clipboard export |
| `src/popup/clipboardText.js` | Shared text clipboard helper used by CSS, SVG, hex, font, and icon copy |
| `src/popup/exportPaletteImage.js` | Shared export helpers (page meta, gradient paint defs) used by SVG/CSS paths |
| `src/popup/paletteLayout.js` | Shared bento layout for popup render and Figma SVG export |
| `src/popup/assetsView.js` / `downloadAsset.js` | Asset grid UI and download / ZIP |
| `src/background/service-worker.js` | In-memory generation cache + validated message router + `chrome.downloads` |
| `src/background/messageHandler.js` | Shared message validation / dispatch (unit-tested) |
| `src/content/highlightFont.js` | Injected on demand to highlight visible text matching a selected font family |
| `src/content/inspectFontText.js` | Injected while Fonts results are visible to inspect hovered page text |
| `src/content/previewColor.js` | Injected on demand to preview swatch/gradient edits on the live page |
| `src/content/imageLightbox.js` | Injected on demand for full-page asset preview |

The popup injects `extractInPage.js` (and `extractAssets.js` for asset tabs) via `chrome.scripting.executeScript`, then runs curation in the extension context using shared core modules. On first open of a page, color extraction starts automatically unless the user has Reset for that page. The Font families tab additionally injects `highlightFont.js`, and while its results are visible it injects `inspectFontText.js` for hover type details; Colors preview injects `previewColor.js` when armed; Images/Icons use `imageLightbox.js` for preview and the service worker for downloads. The per-page preview preference is stored in `chrome.storage.local` (not the generation cache).

---

## 13. Known limitations

Documented by the frozen benchmark and confirmed implementation gaps (not silent bugs — baseline expectations):

| Pattern | Affected sites / notes |
|---------|------------------------|
| Partial page crawl (cookie walls) | Spotify |
| Heavy product demo sample share | Linear |
| Role inversion (brand secondary vs primary) | Slack |
| Warm foundation vs white extraction | Notion |
| Browser link in neutral slot | Framer, Spotify |
| No mid-tone chromatic primary (gray fallback may still assign primary) | Spotify |
| Font benchmark | Not yet in frozen lockfile — color regression only today |
| Lazy-loaded below-fold content | May be under-sampled without real scroll |
| **SVG multi-sample area** | Per-sample SVG area cap can still accumulate when many painted descendants share a root SVG bbox. Can affect cluster area/scoring; foundation roles ignore SVG paint. Frozen fixtures for Apple, Linear, Stripe, and others already contain large SVG Fill/Stroke sample shares — use them to measure impact before changing the algorithm. |
| **Shadow DOM (colours / fonts)** | `extractInPage.js` does **not** traverse `shadowRoot`. Open shadow trees are therefore under-sampled for colours and fonts. `extractAssets.js` **may** traverse open shadow trees via `queryAllDeep`, so Images/Icons coverage can exceed colour/font coverage on the same page. Full Shadow DOM colour/font extraction is future work. |
| **Classifier dual paths** | Live `classifySource` in `extractInPage.js` is authoritative; `classifySourceFromSignals` is a test approximation with known heuristic gaps. |

These represent the current accuracy ceiling. Future work should improve scores via the benchmark workflow without silent regressions on the sites that pass today.
