# Privacy Policy — Prism

**Last updated:** December 25, 2026  
**Version:** 0.10.0

Prism (“the extension”) is a Chrome extension that helps designers extract color palettes, font families, images, and icons from web pages. This policy describes what the extension accesses and how that information is handled.

## Summary

- Prism runs **in your browser**. Extraction and curation do not send page content, palettes, fonts, or asset bytes to Prism-operated servers.
- We do **not** sell or rent your data, and we do **not** share it with third parties for advertising or profiling.
- Prism **does** send limited **product-usage events** to **Google Analytics 4 (GA4)**, operated by Google, so we can understand which features are used, whether extractions or downloads succeed or fail, and how to improve the extension. See [Product analytics (GA4)](#product-analytics-ga4).

## What data the extension accesses

When you use Prism on a website tab, the extension may access:

- **Rendered page styles** on the tab you selected, only while you run extraction:
  - **Colors** — background, text, border, and SVG fill/stroke colors from computed styles
  - **Gradients** — CSS gradient values from computed backgrounds
  - **Typography** — `font-family`, `font-weight`, and related computed font properties on visible text elements
- **Page asset URLs** (and inline SVG markup for icons) for images and icons you browse or download in the Images / Icons tabs.
- **Page metadata** used for export labels (document title, hostname, and optional `og:site_name` / `application-name` meta tags).
- **Tab information** for the active tab you invoked the extension on (such as URL and title), only to run extraction and label exports.
- **Optional live preview edits** on that same tab when you enable “preview on page” — Prism temporarily overrides matching colors/gradients in the page DOM for feedback, and does not send those edits off-device. With the toggle off, palette edits stay in the panel only.
- **Type details while the Fonts tab is open** — hovering text on that tab reads that text’s computed font properties and color locally so the tooltip can show them. Nothing from the hover is stored or sent off-device.

Prism does not read passwords, form fields, or browsing history beyond the tab you are working with, or data from other tabs in the background. Prism does **not** read or extract the browser cookie store directly. When you start a multi-asset ZIP or batch download, or copy SVG code, the extension may fetch those asset URLs **in the page context**. It first tries `credentials: "include"` so same-origin or cookie-gated assets the page could already load can be packaged, then retries once with `credentials: "omit"` if the site’s CORS policy rejects the credentialed request. Cookie use is limited to those requests, under your action (see [Network connections](#network-connections)).

## What the extension does not do

- No account sign-in or user profiles.
- No collection of personal information for marketing.
- No transmission of extracted palettes, font lists, asset files, website URLs, page titles, or raw page samples to Prism developers.
- Analytics events are limited to the coarse product-usage fields described in [Product analytics (GA4)](#product-analytics-ga4); they are not designed to include the browsing or page content listed above.
- No Prism-built fingerprinting beyond a random analytics client identifier stored locally for GA4 continuity.
- No cross-site advertising tracking by Prism.

## Network connections

**Extraction** does not require network access and does not upload page content.

The extension **UI** loads its own chrome typography from Google Fonts (`fonts.googleapis.com` and `fonts.gstatic.com`) when you open the panel. Those requests are made by Chrome to Google’s servers and may include standard connection metadata (such as IP address) as described in [Google’s Privacy Policy](https://policies.google.com/privacy).

**Font card previews:** to show a detected family in its real typeface, the panel may fetch webfont files the page already declared (same-origin or CORS-enabled `http:`/`https:` URLs, or small `data:` fonts) **inside the page context** with `credentials: "omit"`, then register the bytes locally via the FontFace API — or fall back to Google Fonts for that family name. No page HTML or extracted palette data is uploaded to Prism servers as part of preview loading.

**User-initiated downloads:** single-asset saves use Chrome’s `downloads` API with the asset URL you selected (`http:`, `https:`, `data:`, or `blob:`). Multi-select ZIP / batch packaging, and copying SVG markup, may additionally `fetch` those URLs inside the active tab (page context). The first request includes the site’s cookies where the browser would normally send them for that page; if the site rejects that credentialed request, Prism retries once without cookies. Prism does not upload those bytes to Prism servers; they are assembled locally for your download.

**Product analytics (GA4):** with a Measurement ID configured in the extension package, Prism may send usage event hits to Google Analytics (`www.google-analytics.com`) as described below. If an analytics request fails, Prism features continue to work.

## Product analytics (GA4)

### Purpose and provider

Prism uses **Google Analytics 4**, a service provided by **Google**, to understand aggregate feature usage and reliability — for example whether the extension was opened, whether color/font/asset extraction started, completed, or failed, which tabs people use, and whether downloads succeed. This helps improve Prism. Google processes these hits under [Google’s Privacy Policy](https://policies.google.com/privacy).

### How events are sent

- Events are sent from the extension UI to Google’s browser-style collect endpoint: `https://www.google-analytics.com/g/collect`.
- Prism does **not** load remote analytics JavaScript such as `gtag.js`.
- Prism does **not** use Google’s documented Measurement Protocol (`/mp/collect`) and does **not** ship a Measurement Protocol API secret.
- A public GA4 Measurement ID is configured in the extension package (`src/core/analyticsConfig.js`). Measurement IDs are not secrets.
- On your device, Prism may store a random analytics **client id** and short-lived **session** values in `chrome.storage.local` so GA4 can relate events from the same installation over time. These values are not linked to a Prism account (Prism has no accounts).

### Representative events

Depending on how you use Prism, the extension may attempt to send events such as:

- Extension opened
- Color / page extraction started, completed, or failed
- Feature tabs opened (for example Colors or Fonts)
- Images or Icons tab viewed
- Individual colors copied; palette shuffled
- Palette / CSS view switched
- Full palette copied as SVG or as CSS
- Live page-preview toggle changed
- Font highlighted on the page
- Image previewed in the lightbox
- Image or icon download succeeded or failed
- Reload clicked on Fonts, Images, or Icons

Not every implemented event necessarily appears in Google Analytics for every action (for example network failures, filtering on Google’s side, or an action that did not complete successfully). Event names and parameters are defined in the extension’s analytics utility.

### Parameters that may be included

The analytics utility allowlists coarse fields only. Examples include:

| Parameter | Meaning (examples) |
|-----------|--------------------|
| Event name | Which action was recorded |
| `extension_version` | Version from the extension manifest |
| `mode` / `tab_name` | Feature area such as colors, fonts, images, or icons |
| `view_mode` | Palette vs CSS content view |
| `color_format` | How a color/palette was copied (`hex`, `css`, or `svg`) — not the color values |
| `color_count` | Number of palette colors involved, when relevant |
| `duration_ms` | How long an extraction attempt took |
| `error_category` | Predefined failure label such as `timeout`, `injection_failed`, or `no_palette` (not raw error text) |
| `enabled` | Live preview on or off |
| `asset_type` | `image` or `icon` |
| `download_outcome` | `success`, `partial`, or `failed` for downloads |

Requests also include technical fields required by the collect endpoint (for example a client id, session id, and a synthetic document location pointing at the extension’s own UI path such as `chrome-extension://…/popup` — **not** the website you were scanning).

Google’s servers may also receive standard connection metadata (such as IP address) as described in [Google’s Privacy Policy](https://policies.google.com/privacy). Prism does not control how long Google retains analytics data.

### What Prism’s analytics code is designed not to send

The extension’s sanitization and call sites are written so analytics parameters **do not** include:

- Website URLs or page titles of the tab you scan
- Asset URLs or filenames
- Browsing history
- Extracted colors, fonts, raw CSS, SVG markup, or page HTML
- Personal information such as names, emails, or user account identifiers

Blocked parameter names (for example keys resembling `url`, `title`, or `filename`) and values that look like web URLs are dropped before send. This describes Prism’s intended design and code safeguards; it is not a guarantee about every possible network condition or about data Google may associate with a request on its own (such as IP address).

### User controls

Prism does **not** currently offer a user-facing setting to turn analytics off inside the extension UI.

Analytics requests are only attempted when a valid GA4 Measurement ID is present in the packaged configuration. There is no in-product opt-out toggle. Clearing site data for the extension may remove the locally stored analytics client/session ids, but a new client id may be created the next time analytics runs if a Measurement ID remains configured.

## Permissions (why they exist)

| Permission | Purpose |
|------------|---------|
| `activeTab` | Access the tab you clicked the extension icon on, only while you use Prism |
| `scripting` | Inject a short-lived script to sample colors, gradients, typography, and asset URLs on that tab |
| `clipboardWrite` | Copy the generated palette SVG/CSS, a font family name, or SVG icon markup when you click copy |
| `downloads` | Save an image/icon (or a zip of your multi-select) to your Downloads folder when you click Download |
| `storage` | Remember the per-page “preview on page” preference, and a random analytics client/session id used for GA4, in `chrome.storage.local` on your device |

`web_accessible_resources` allows the in-page panel (iframe) to load the extension UI on sites you visit. It does not grant ongoing access to all sites without your action.

## Data retention

Extracted palettes, fonts, gradients, and asset lists are kept **only on your device** (never on Prism remote servers). Clipboard and Downloads copies you create remain under your control.

**In-session reuse:** after an extraction, the extension service worker may hold a generation cache for that page key (`tabId` + URL) in an **in-memory `Map`**. Closing the in-page panel does **not** by itself clear that cache, so reopening Prism on the same tab/URL can reuse results without immediately re-scanning while that service worker stays alive. Chrome may terminate the service worker when idle; there is **no fixed retention timer** enforced by Prism.

**Invalidation / clearing (verified behaviour):**

- Navigating to a different URL (or tab) uses a different page key; prior keys are not automatically deleted from the map but are no longer selected for that session UI.
- **Reset** in the panel clears that mode’s results in the UI and persists the updated cache snapshot for the current page key (it does not wipe unrelated keys).
- The worker’s `prism-generation-cache-clear` message can delete one page key when invoked; the panel close path does not currently send it.
- Full process / worker restart drops the in-memory map.

**Local preference storage:** when you use “preview on page,” Prism may write a small per-page preference (`enabled` + timestamp) under a key derived from that page’s origin and path in `chrome.storage.local`. Prism keeps at most 80 of those keys and drops entries older than 90 days. That preference stays on your device; Prism does not sync it to remote servers. Prism may also store a random analytics client id and session timestamps in `chrome.storage.local` for GA4 (see [Product analytics (GA4)](#product-analytics-ga4)). Generation results (palettes, fonts, assets) are still **not** written to `chrome.storage` — only the in-memory service-worker cache and whatever you explicitly download or copy.

## Children

Prism is not directed at children under 13, and we do not knowingly collect personal information from children.

## Changes

We may update this policy for new features or legal requirements. The “Last updated” date at the top will change when we do.

## Contact

For privacy questions about this extension, open an issue on the project repository or contact the developer listed on the Chrome Web Store listing.
