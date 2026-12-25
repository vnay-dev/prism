# Prism: Color Palette Extractor & Font Finder

Extract any website's color palette, paste to Figma, copy CSS, find fonts, and download images & SVG icons. Runs locally.

Chrome extension that extracts a curated **8-color design palette**, **font families**, **images**, and **icons** from any live web page. Colors are sampled from rendered DOM styles (backgrounds, text, borders, icons, gradients), clustered, scored, and assigned semantic roles. Typography is sampled from computed `font-family` and `font-weight` on visible text, then ranked and filtered so you get the families and weights that actually matter on the page.

**Version:** 0.10.2 · [Release notes](./RELEASE_NOTES.md)

## Features

### Color palette
- Full-page virtual section scan with importance weighting (not just CSS variables)
- Semantic role assignment — foundation, primary, secondary, accent, and neutral
- **Usage labels** — Background, Text, and Accent based on how colors are painted on the page
- **Gradients** — curated CSS gradients from the page, with one-click CSS copy and an in-panel gradient editor
- Bento-style 8-swatch preview with hex tooltips and per-swatch edit (in-place picker with HEX / RGB / HSL)
- **Site brand** — page logo and name shown beside the Organized / Stack toggle
- **Organized** and **Stack** layout toggle — stack orders colors as a hue progression
- **Shuffle** alternate palettes from the same page using real sampled site colors
- Palettes keep a **primary** hero swatch whenever the page has usable color
- **Copy color palette to Figma** — paste editable SVG layers (brand, swatches, gradients) onto the Figma canvas
- **CSS export** — Colors view toggle for palette CSS variables, with one-click **Copy CSS**
- **Preview on page** — optional toggle so swatch/gradient edits paint onto the live page

### Font families
- Same virtual section scan collects typography from visible text elements
- Ranks font families by area, importance, heading usage, and content zone
- Renders each font card in the site’s actual typeface (skips metric placeholders like “Inter Placeholder”)
- Shows **usage roles** on each card (H1–H6, Body, Button, Link) when detected
- Snaps weights to standard CSS values (400, 500, 600, …) and filters insignificant outliers
- Filters emoji and generic system fallbacks where possible
- Per-family copy button (family name to clipboard)
- Highlight a family on the live page — select a font card to mark every visible run of text that uses it (more reveal as you scroll)
- Hover any text on the page while the Fonts tab is open to see its family, size, weight, line height, letter spacing, and color

### Images & icons
- **Images** and **Icons** tabs curate prominent page assets (including inline SVG icons)
- Lightbox preview; download a single asset or multi-select as a ZIP
- **Copy SVG code** on Icons — one-click clipboard copy of SVG markup from the tile

### Panel
- Four tabs: **Color palette**, **Font families**, **Images**, and **Icons** — separate extract and reset flows per tab
- **Auto-extract** when you open Prism on a supported page (Reset returns to manual Extract)
- In-page panel (iframe) on normal sites; guidance-only popup on restricted pages (`chrome://`, New Tab, etc.)
- Extraction runs locally in the browser; page data is not sent to our servers

## Install (development)

1. Clone this repo and open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the repo root (the folder containing `manifest.json`).

## Usage

1. Open a tab with the site you want to sample.
2. Click the **Prism** extension icon — the panel opens immediately and extraction starts automatically on supported pages, with a short loader while colors, fonts, images, and icons are scanned together. Only the tabs with actual results appear once it finishes, even on long or content-heavy pages.
3. Choose a tab:
   - **Color palette** — review usage-labeled swatches and gradients (with the site brand above), switch **Organized** / **Stack** / **CSS**, optionally **Shuffle** or edit swatches and gradients, toggle **Preview on page**, then **Copy color palette to Figma** (or **Copy CSS**) and paste into Figma or code.
   - **Font families** — each card previews the family in its own typeface and shows usage roles when known; use the copy icon to copy the name, select a card to highlight that font’s text on the page, or hover any page text to inspect its type.
   - **Images** / **Icons** — preview assets in a lightbox; download one file or multi-select as a ZIP. On Icons, use the top-right copy control to paste SVG code.
4. Use **Reset** if you want to return to manual Extract.

See [RELEASE_NOTES.md](./RELEASE_NOTES.md) for version history and store publish notes.

## Chrome Web Store package

Build an upload-ready ZIP (runtime files only — no tests, scripts, or `node_modules`):

```bash
npm run package:store
```

Output: `dist/prism-0.10.2.zip`

**Privacy policy:** See [PRIVACY.md](./PRIVACY.md). Host it at a public URL (for example GitHub Pages on this repo) and paste that link into the Chrome Web Store listing.

**Permission justification (for the store form):**

- `activeTab` — Access only the tab where the user clicked the Prism icon, to sample styles when they click Extract.
- `scripting` — Inject a short-lived, self-contained script on that tab to read rendered styles and asset URLs.
- `clipboardWrite` — Copy the palette SVG/CSS, individual font family names, or SVG icon markup when the user clicks copy.
- `downloads` — Save an image/icon or a ZIP of the user’s multi-select to Downloads when they click Download.
- `storage` — Remember the per-page “preview on page” preference in `chrome.storage.local`.
- `web_accessible_resources` — Load the extension panel UI inside an iframe on the page the user is viewing; does not grant background access to all sites.

## Development

Requires [Node.js](https://nodejs.org/) 18+ for tests and benchmark tooling.

```bash
npm test                 # unit + benchmark regression tests
npm run test:benchmark   # benchmark tests only
npm run benchmark:lock   # regenerate frozen color baseline (intentional changes only)
npm run package:store    # store ZIP + service-worker import graph check
npm run security:sw-imports
npm run security:invariants
npm run security:permissions
npm run security:deps
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the extraction pipeline and module map. Production review contracts live in [QUALITY.md](./QUALITY.md). Benchmark details are in [benchmark/README.md](./benchmark/README.md).

### Manual smoke test (Chrome)

Automated tests do **not** drive a real browser. After load-unpacked changes that touch the panel, service worker, or downloads, verify in Chrome:

| Step | What to check | Needs real Chrome |
|------|---------------|-------------------|
| 1. Open panel | Click the Prism icon on a normal https site; in-page panel appears | Yes |
| 2. Auto-resize | Panel height hugs content after load / tab switches | Yes |
| 3. Drag | Drag the panel header; position sticks and stays on-screen | Yes |
| 4. Close | Close control (or backdrop) removes the panel | Yes |
| 5. Reopen + cache | Reopen on the same tab/URL; prior results reuse without a full re-scan while the service worker is alive | Yes |
| 6. Single download | Icons/Images → download one asset; file appears in Downloads | Yes |
| 7. ZIP download | Multi-select → ZIP download succeeds (cookie-gated same-origin assets may still work) | Yes |

Restricted pages (`chrome://`, New Tab) should still open the guidance popup window instead of the in-page panel.

## Project structure

```
manifest.json          Chrome extension manifest (MV3)
icons/                 Extension icons (required for store)
src/
  background/          Toolbar click → panel injection
  content/             In-page color, font, gradient, and asset extraction
  core/                Clustering, scoring, roles, font/asset/gradient curation
  popup/               Tabbed panel UI
tests/                 Node test runner suites
benchmark/             Frozen 11-site color+font baseline (lockfile, extractions, regen)
scripts/               Store packaging, version sync, git hooks
```

## Permissions and network

| Permission | Why |
|------------|-----|
| `activeTab` | Access the tab you invoked Prism on, only while you use it |
| `scripting` | Inject the extraction script into that tab |
| `clipboardWrite` | Copy the palette SVG/CSS, font family names, or SVG icon markup |
| `downloads` | Save images/icons (or a ZIP) when you click Download |
| `storage` | Remember the per-page “preview on page” preference (and analytics client/session ids when GA4 is configured) |

**Network:** Extraction does not use the network. The panel UI loads [Google Fonts](https://fonts.google.com/) (Google Sans and Material Symbols) from `fonts.googleapis.com` / `fonts.gstatic.com` when you open Prism, and may fetch page-declared webfont bytes in the page context (then register them locally) or fall back to Google Fonts so Fonts-tab cards preview in the real typeface; see [PRIVACY.md](./PRIVACY.md).

Product-usage analytics may be sent to Google Analytics 4 when a Measurement ID is set in `src/core/analyticsConfig.js` (see [PRIVACY.md](./PRIVACY.md)). No remote palette or typography sync — local `chrome.storage` is used for the preview toggle preference and a random analytics client/session id.

## License

Not yet specified.
