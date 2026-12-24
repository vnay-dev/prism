/**
 * Full-page visual identity extraction (injected, self-contained).
 * Virtual section scan (no page scroll) — maps document bands, collects rendered colors.
 */
window.__prismExtractPalette = async function extractPaletteInPage(options = {}) {
  const maxMillis = options.maxMillis || 10000;
  const colorCache = new Map();
  const startedAt = performance.now();

  function collectScanNodes() {
    const out = [];
    const visit = (root) => {
      if (!root?.querySelectorAll) return;
      let nodes;
      try {
        nodes = root.querySelectorAll("*");
      } catch {
        return;
      }
      for (let i = 0; i < nodes.length; i += 1) {
        const el = nodes[i];
        out.push(el);
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(document);
    return out;
  }

  // Wait briefly for webfonts so canvas availability matches what the page is
  // actually painting (avoids reporting a later fallback like "Helvetica Neue"
  // while "SF Pro Text" is still loading, then failing to highlight it).
  // The overall maxMillis clock includes this wait so the popup timeout can
  // cover font loading plus DOM sampling.
  //
  // `document.fonts.ready` alone is not enough: webfonts are lazy, so right
  // after page load a face like "SF Pro Text" may not have started loading
  // yet and `ready` resolves immediately. Canvas detection then sees it as
  // missing and we'd report the fallback ("Helvetica Neue"). Explicitly
  // request every family used by the page's text so detection is accurate on
  // the very first run.
  try {
    if (document.fonts?.load) {
      const stacks = new Set();
      const nodes = collectScanNodes().filter((el) => {
        const tag = el.tagName;
        return tag !== "SCRIPT" && tag !== "STYLE" && tag !== "NOSCRIPT" && tag !== "SVG" && tag !== "PATH";
      });
      const limit = Math.min(nodes.length, 1500);
      for (let i = 0; i < limit; i += 1) {
        const el = nodes[i];
        if (!el.childNodes) continue;
        let hasText = el === document.body;
        for (const child of el.childNodes) {
          if (child.nodeType === 3 && child.nodeValue.trim()) {
            hasText = true;
            break;
          }
        }
        if (!hasText) continue;
        const cs = getComputedStyle(el);
        stacks.add(`${cs.fontWeight}|${cs.fontStyle}|${cs.fontFamily}`);
        if (stacks.size >= 60) break;
      }
      const loads = [];
      for (const entry of stacks) {
        const [weight, style, family] = entry.split("|");
        loads.push(
          document.fonts.load(`${style} ${weight} 16px ${family}`, "Aa").catch(() => [])
        );
      }
      if (loads.length) {
        await Promise.race([
          Promise.all(loads),
          new Promise((resolve) => setTimeout(resolve, 2500))
        ]);
      }
    }
    if (document.fonts?.ready) {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1200))
      ]);
    }
  } catch (_err) {
    /* fonts API unavailable — continue with canvas detection alone */
  }

  function parseHex(raw) {
    const value = raw.trim().toLowerCase();
    if (/^#([0-9a-f]{3}|[0-9a-f]{4})$/i.test(value)) {
      const p = value.slice(1).split("");
      const [r, g, b, a] = p;
      return { r: parseInt(r + r, 16), g: parseInt(g + g, 16), b: parseInt(b + b, 16), a: a ? parseInt(a + a, 16) / 255 : 1 };
    }
    if (/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) {
      const h = value.slice(1);
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
      };
    }
    return null;
  }

  function parseRgb(raw) {
    const m = raw.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\)/i);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  }

  // Modern CSS (oklch, oklab, color(), lab(), …) often comes back from
  // getComputedStyle untouched. Canvas fillStyle accepts those forms and
  // getImageData always yields sRGB bytes — the reliable conversion path.
  let colorResolveCtx = null;
  function resolveCssColorViaCanvas(raw) {
    try {
      if (!colorResolveCtx) {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        colorResolveCtx = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
      }
      if (!colorResolveCtx) return null;
      colorResolveCtx.clearRect(0, 0, 1, 1);
      colorResolveCtx.fillStyle = "#000000";
      colorResolveCtx.fillStyle = raw;
      colorResolveCtx.fillRect(0, 0, 1, 1);
      const data = colorResolveCtx.getImageData(0, 0, 1, 1).data;
      return { r: data[0], g: data[1], b: data[2], a: data[3] / 255 };
    } catch (_err) {
      return null;
    }
  }

  function rgbaFromCssColor(raw) {
    if (!raw || typeof raw !== "string") return null;
    const key = raw.trim().toLowerCase();
    if (colorCache.has(key)) return colorCache.get(key);
    if (["transparent", "inherit", "initial", "unset"].includes(key) || /gradient/i.test(key)) {
      colorCache.set(key, null);
      return null;
    }
    const parsed = parseRgb(key) || parseHex(key) || resolveCssColorViaCanvas(raw.trim());
    if (!parsed || parsed.a < 0.04) {
      colorCache.set(key, null);
      return null;
    }
    colorCache.set(key, parsed);
    return parsed;
  }

  function toHex({ r, g, b }) {
    const h = (v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0");
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function toHsl({ r, g, b }) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (d > 0) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function rgbToLab({ r, g, b }) {
    let rn = r / 255, gn = g / 255, bn = b / 255;
    const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    rn = lin(rn); gn = lin(gn); bn = lin(bn);
    const x = (rn * 0.4124 + gn * 0.3576 + bn * 0.1805) / 0.95047;
    const y = rn * 0.2126 + gn * 0.7152 + bn * 0.0722;
    const z = (rn * 0.0193 + gn * 0.1192 + bn * 0.9505) / 1.08883;
    const f = (t) => (t > 0.008856 ? t ** (1 / 3) : 7.787 * t + 16 / 116);
    const fy = f(y);
    return { l: 116 * fy - 16, a: 500 * (f(x) - fy), b: 200 * (fy - f(z)) };
  }

  function deltaE(a, b) {
    const dl = a.l - b.l, da = a.a - b.a, db = a.b - b.b;
    return Math.sqrt(dl * dl + da * da + db * db);
  }

  function classTokens(el) {
    const raw =
      typeof el?.className === "string"
        ? el.className
        : el?.getAttribute?.("class") || "";
    return String(raw)
      .split(/\s+/)
      .filter(Boolean);
  }

  function isSyntaxClassToken(token) {
    const value = String(token || "").toLowerCase();
    if (!value) return false;
    if (value === "hljs" || value.startsWith("hljs-")) return true;
    if (value === "prism" || value === "prism-code" || value.startsWith("prism-token")) return true;
    if (value.startsWith("language-")) return true;
    if (value === "token" || value.startsWith("token-")) return true;
    return false;
  }

  function isSyntax(el) {
    if (!el) return false;
    if (el.closest?.("pre, code")) return true;
    let cur = el;
    for (let i = 0; i < 12 && cur && cur.nodeType === 1; i += 1) {
      for (const token of classTokens(cur)) {
        if (isSyntaxClassToken(token)) return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isChart(el) {
    const blob = `${el.className} ${el.id} ${el.getAttribute("aria-label") || ""}`.toLowerCase();
    return /chart|graph|recharts|d3|plot|visualization|sparkline|canvas/.test(blob) || !!el.closest("svg[class*='chart' i]");
  }

  const SOURCE_WEIGHT = {
    hero_cta: 10,
    primary_button: 9,
    navigation: 8,
    global_background: 8,
    hero_background: 8,
    logo: 8,
    repeated_section_bg: 7,
    major_container: 6,
    illustration: 5,
    card: 4,
    promo_content: 2,
    blog_card: 2,
    marketing_banner: 2,
    dynamic_content: 2,
    success_state: 1,
    warning_state: 1,
    error_state: 1,
    alert: 1,
    notification: 1,
    status_chip: 1,
    chart: 1,
    syntax_highlight: 0.5,
    demo_navigation: 1,
    demo_sidebar: 1,
    demo_status: 1,
    demo_illustration: 2,
    default: 3
  };

  const PRODUCT_DEMO_SELECTOR = [
    '[class*="IssueView" i]',
    '[class*="SlackIssue" i]',
    '[class*="Plan_" i]',
    '[class*="Monitor_" i]',
    '[class*="Build_cmdk" i]',
    '[class*="Build_blink" i]',
    '[class*="page_panel" i]',
    '[class*="Sidebar_navItem" i]',
    '[class*="Sidebar_navItems" i]',
    '[class*="Sidebar_sidebar" i]',
    '[class*="mock" i]',
    '[class*="preview" i]',
    '[class*="screenshot" i]',
    '[class*="product-demo" i]',
    '[class*="browser-window" i]',
    '[class*="device-frame" i]',
    '[class*="kanban" i]',
    '[class*="timelineContent" i]',
    '[class*="chatBox" i]',
    '[class*="agentChart" i]',
    '[class*="initiativesBox" i]'
  ].join(", ");

  function isInsideProductDemo(el) {
    return !!el.closest(PRODUCT_DEMO_SELECTOR);
  }

  function detectContentZone(el) {
    if (isInsideProductDemo(el)) return "product_demo";

    const siteHeader = el.closest("header");
    if (siteHeader && !isInsideProductDemo(siteHeader)) return "website_chrome";

    const siteNav = el.closest('nav, [role="navigation"]');
    if (siteNav && !isInsideProductDemo(siteNav)) return "website_chrome";

    if (el.closest("footer") && !isInsideProductDemo(el.closest("footer"))) return "website_chrome";

    const marketingHero = el.closest('[class*="Hero_" i], [id*="hero" i]');
    if (marketingHero && !isInsideProductDemo(marketingHero)) return "website_chrome";

    return "page_content";
  }

  function isStatusLike(blob, context) {
    if (
      /success|positive|complete|verified|passed|done/.test(blob) &&
      /badge|tag|chip|pill|status|toast|alert|banner|label|dot/.test(blob)
    ) {
      return true;
    }
    if (
      /warning|caution|pending|attention|at risk|risk/.test(blob) &&
      /badge|tag|chip|pill|status|toast|alert|banner|label|dot/.test(blob)
    ) {
      return true;
    }
    if (
      /error|danger|fail|invalid|destructive/.test(blob) &&
      /badge|tag|chip|pill|status|toast|alert|banner|label|dot/.test(blob)
    ) {
      return true;
    }
    if (/labeldot|status|badge|chip|pill/.test(blob)) return true;
    if (context === "icon" && /sidebar|navitem|nav-item/.test(blob)) return true;
    return false;
  }

  function classifySource(el, rect, sectionIndex, vh, prop, context, contentZone) {
    const tag = el.tagName || "";
    const classText = typeof el.className === "string" ? el.className : "";
    const idText = el.id || "";
    const ariaLabel = el.getAttribute("aria-label") || "";
    const role = el.getAttribute("role") || "";
    const text = (el.innerText || "").slice(0, 80);
    const blob = `${classText} ${idText} ${ariaLabel} ${text}`.toLowerCase();
    const inNav = !!el.closest('nav, [role="navigation"]');
    const inHeader = !!el.closest("header");
    const inFooter = !!el.closest("footer");
    const inHero =
      sectionIndex === 0 ||
      rect.top < vh * 0.9 ||
      !!el.closest('[class*="hero" i], [id*="hero" i], main > section:first-of-type');
    const chromeHero = contentZone === "website_chrome" && inHero;

    if (isSyntax(el)) return "syntax_highlight";
    if (isChart(el)) return "chart";

    if (contentZone === "product_demo") {
      if (inNav || role === "navigation" || tag === "NAV" || /sidebar|navitem|nav-item/.test(blob)) {
        if (isStatusLike(blob, context)) return "demo_status";
        if (/sidebar/.test(blob)) return "demo_sidebar";
        return "demo_navigation";
      }
      if (isStatusLike(blob, context)) return "demo_status";
      if (context === "icon" || tag === "SVG") return "demo_illustration";
      if (prop === "backgroundColor" || context === "surface") return "demo_illustration";
      return "default";
    }

    if (/success|positive|complete|verified|passed|done/.test(blob) && /badge|tag|chip|pill|status|toast|alert|banner|label/.test(blob)) {
      return "success_state";
    }
    if (/warning|caution|pending|attention/.test(blob) && /badge|tag|chip|pill|status|toast|alert|banner|label/.test(blob)) {
      return "warning_state";
    }
    if (/error|danger|fail|invalid|destructive/.test(blob) && /badge|tag|chip|pill|status|toast|alert|banner|label/.test(blob)) {
      return "error_state";
    }
    if (/alert|toast|notification|snackbar/.test(blob)) return "alert";
    if (/badge|chip|pill|status|tag-label/.test(blob)) return "status_chip";

    if (/promo|promotion|offer|sale|campaign|advert/.test(blob)) return "promo_content";
    if (/blog|article|post-card|newsletter/.test(blob)) return "blog_card";
    if (/banner|billboard|hero-ad/.test(blob)) return "marketing_banner";

    if (inNav || role === "navigation" || tag === "NAV") return "navigation";
    if (/logo|brand-mark|wordmark/.test(blob) || (tag === "SVG" && inHeader)) return "logo";

    if (chromeHero) {
      if (context === "button" || tag === "BUTTON" || role === "button") return "hero_cta";
      if (prop === "backgroundColor" || context === "surface") return "hero_background";
    }

    if (context === "button" || tag === "BUTTON" || role === "button") return "primary_button";
    // Link fills are interactive accents (chips, pills, styled anchors) — not
    // page surfaces. Treating them as major_container inflated repeated small
    // elements over real backgrounds once modern CSS colors began parsing.
    if (context === "link" && prop === "backgroundColor") return "default";
    if ((tag === "BODY" || tag === "HTML") && (prop === "backgroundColor" || context === "surface")) return "global_background";
    if (inHeader && (prop === "backgroundColor" || context === "surface")) return "global_background";
    if (sectionIndex === 0 && (prop === "backgroundColor" || context === "surface") && rect.width * rect.height > vw * vh * 0.5) {
      return "global_background";
    }
    if (prop === "backgroundColor" || context === "surface") {
      const surfaceArea = rect.width * rect.height;
      const viewportArea = Math.max(vw * vh, 1);
      // Badges, chips, tags, and other localized fills are not page canvas.
      // Keep them out of major_container so they cannot enter Background via
      // page-surface attribution — large cards/panels still qualify below.
      const localSurface =
        surfaceArea > 0 && surfaceArea < Math.max(10000, viewportArea * 0.012);
      if (localSurface) {
        if (isStatusLike(blob, context) || /badge|chip|pill|tag|label/.test(blob)) {
          return "status_chip";
        }
        return "default";
      }
      if (/card|tile|feature/.test(blob) || el.closest?.('[class*="card" i], article')) {
        return "card";
      }
      if (/section|container|wrapper|layout|shell|page/.test(blob)) return "repeated_section_bg";
      if (tag === "MAIN" || tag === "SECTION" || tag === "ARTICLE") return "repeated_section_bg";
      return "major_container";
    }

    if (context === "icon" || tag === "SVG") return "illustration";
    if (/card|tile|feature/.test(blob) || el.closest("article")) return "card";
    if (inFooter) return "default";

    return "default";
  }

  function parsePx(val) {
    if (!val || val === "normal") return 0;
    const n = parseFloat(val);
    return Number.isFinite(n) ? n : 0;
  }

  const AREA_SOURCE_LABEL = {
    backgroundColor: "Background",
    color: "Text",
    borderTopColor: "Border",
    fill: "SVG Fill",
    stroke: "SVG Stroke"
  };

  // Screen-reader-only / clipped nodes still report layout rects via
  // getClientRects(), which would otherwise invent font samples (and later
  // "highlights") for text the user cannot see — e.g. NYT's visually-hidden
  // chrome that inherits body "Times New Roman".
  function isVisuallyHidden(el, styles, rect) {
    if (!el) return true;
    const s = styles || getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return true;
    if (Number(s.opacity) < 0.05) return true;

    const clip = s.clip || "";
    if (/rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/i.test(clip)) {
      return true;
    }

    const clipPath = s.clipPath || s.webkitClipPath || "";
    if (clipPath && clipPath !== "none") {
      if (/inset\(\s*50%\s*\)/i.test(clipPath)) return true;
      if (/inset\(\s*100%\s*\)/i.test(clipPath)) return true;
      if (/circle\(\s*0/i.test(clipPath)) return true;
    }

    const box = rect || el.getBoundingClientRect();
    if (
      (s.position === "absolute" || s.position === "fixed") &&
      s.overflow === "hidden" &&
      box.width <= 1 &&
      box.height <= 1
    ) {
      return true;
    }

    return false;
  }

  function measureTextArea(el, styles) {
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return 0;
    if (isVisuallyHidden(el, styles, rect)) return 0;

    let area = 0;
    const hasTextElementChild = [...el.children].some((child) => {
      const cr = child.getBoundingClientRect();
      return cr.width > 0 && cr.height > 0 && (child.textContent || "").trim().length > 0;
    });

    const textNodes = [];
    if (hasTextElementChild) {
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) textNodes.push(node);
      }
    } else {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          return node.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        }
      });
      let node;
      while ((node = walker.nextNode())) textNodes.push(node);
    }

    for (const node of textNodes) {
      try {
        const range = document.createRange();
        range.selectNodeContents(node);
        const boxes = range.getClientRects();
        for (let i = 0; i < boxes.length; i += 1) {
          area += boxes[i].width * boxes[i].height;
        }
      } catch (_err) {
        /* ignore range errors on detached nodes */
      }
    }
    if (area > 0) return area;

    // Fall back to an estimate, but only for this element's OWN text. Using
    // el.textContent here would attribute descendant text — which child
    // elements render in their own fonts — to this element, fabricating
    // phantom font families for containers that merely set a font-family
    // their children override (e.g. a button styled "Arial" whose label span
    // actually renders in "Inter").
    const text = textNodes.map((node) => node.textContent).join("").trim();
    if (!text.length) return 0;

    const fontSize = parsePx(styles.fontSize) || 16;
    const lineHeightRaw = styles.lineHeight;
    let lineHeight = fontSize * 1.2;
    if (lineHeightRaw && lineHeightRaw !== "normal") {
      lineHeight = lineHeightRaw.endsWith("px")
        ? parsePx(lineHeightRaw)
        : fontSize * parseFloat(lineHeightRaw);
    }
    const avgCharWidth = fontSize * 0.55;
    const textWidth = Math.min(text.length * avgCharWidth, rect.width);
    const lines = Math.max(1, Math.ceil(textWidth / Math.max(rect.width, 1)));
    return Math.min(rect.width * rect.height, lines * lineHeight * textWidth);
  }

  function measureBorderArea(styles, rect) {
    const bt = parsePx(styles.borderTopWidth);
    const br = parsePx(styles.borderRightWidth);
    const bb = parsePx(styles.borderBottomWidth);
    const bl = parsePx(styles.borderLeftWidth);
    return bt * rect.width + bb * rect.width + bl * rect.height + br * rect.height;
  }

  function measureSvgArea(el) {
    const svg = el.tagName === "SVG" ? el : el.closest("svg");
    const target = svg || el;
    const r = target.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return 0;
    const rawArea = r.width * r.height;
    const svgCap = Math.max(2500, vw * vh * 0.015);
    return Math.min(rawArea, svgCap);
  }

  function computeColorArea(el, styles, rect, js) {
    switch (js) {
      case "backgroundColor":
        return rect.width * rect.height;
      case "color":
        return measureTextArea(el, styles);
      case "borderTopColor":
        return measureBorderArea(styles, rect);
      case "fill":
      case "stroke":
        return measureSvgArea(el);
      default:
        return rect.width * rect.height;
    }
  }

  function getContext(el, prop) {
    const tag = el.tagName;
    if (tag === "BUTTON" || el.getAttribute("role") === "button") return "button";
    if (tag === "A") return "link";
    if (tag === "SVG" || prop === "fill" || prop === "stroke") return "icon";
    if (/^H[1-6]$/.test(tag)) return "heading";
    if (prop === "backgroundColor") return "surface";
    if (prop === "color") return "text";
    if (prop === "borderTopColor") return "border";
    return "other";
  }

  const GENERIC_FAMILIES = new Set([
    "serif",
    "sans-serif",
    "monospace",
    "cursive",
    "fantasy",
    "system-ui",
    "ui-serif",
    "ui-sans-serif",
    "ui-monospace",
    "ui-rounded",
    "inherit",
    "initial",
    "unset"
  ]);

  function parseFontStack(fontFamily) {
    if (!fontFamily || typeof fontFamily !== "string") return [];
    return fontFamily
      .split(",")
      .map((part) => part.trim().replace(/^['"]|['"]$/g, ""))
      .filter(Boolean);
  }

  function isMetricPlaceholderFont(family) {
    const key = (family || "").trim().toLowerCase();
    return key.endsWith(" placeholder") || key.endsWith(" fallback");
  }

  function resolvePrimaryFont(families) {
    if (!families.length) return "";
    for (const family of families) {
      if (GENERIC_FAMILIES.has(family.toLowerCase())) continue;
      if (isMetricPlaceholderFont(family)) continue;
      return family;
    }
    for (const family of families) {
      if (!GENERIC_FAMILIES.has(family.toLowerCase())) return family;
    }
    return families[0];
  }

  // Canvas-based detection of whether a font family is actually installed or
  // loaded. A declared family is only rendered if the browser actually has it;
  // otherwise the glyph metrics fall back to the generic baseline and match it.
  const fontAvailabilityCache = new Map();
  const FONT_DETECT_BASELINES = ["monospace", "sans-serif", "serif"];
  const FONT_DETECT_STRING = "mmmmmmmmmmlliWWWaaaggg0123456789";
  const FONT_DETECT_PX = "72px";
  let fontDetectCtx = null;
  let fontBaselineWidths = null;

  function ensureFontDetect() {
    if (fontDetectCtx) return true;
    try {
      const canvas = document.createElement("canvas");
      fontDetectCtx = canvas.getContext("2d");
      if (!fontDetectCtx) return false;
      fontBaselineWidths = {};
      for (const base of FONT_DETECT_BASELINES) {
        fontDetectCtx.font = `${FONT_DETECT_PX} ${base}`;
        fontBaselineWidths[base] = fontDetectCtx.measureText(FONT_DETECT_STRING).width;
      }
      return true;
    } catch (_err) {
      fontDetectCtx = null;
      return false;
    }
  }

  function isFontAvailable(family) {
    if (!family) return false;
    const key = family.toLowerCase();
    if (GENERIC_FAMILIES.has(key)) return true;
    if (fontAvailabilityCache.has(key)) return fontAvailabilityCache.get(key);
    if (!ensureFontDetect()) {
      // Detection unavailable — assume present so we don't drop real fonts.
      fontAvailabilityCache.set(key, true);
      return true;
    }
    let available = false;
    const escaped = family.replace(/(['"\\])/g, "\\$1");
    for (const base of FONT_DETECT_BASELINES) {
      fontDetectCtx.font = `${FONT_DETECT_PX} "${escaped}", ${base}`;
      if (fontDetectCtx.measureText(FONT_DETECT_STRING).width !== fontBaselineWidths[base]) {
        available = true;
        break;
      }
    }
    fontAvailabilityCache.set(key, available);
    return available;
  }

  // Resolve the family the browser *actually renders* rather than the first
  // name declared in the CSS stack. Pages frequently list a brand font that the
  // visitor doesn't have installed (e.g. "Mona Sans", "Segoe UI", sans-serif);
  // the browser silently falls back to the next available family, so reporting
  // the first declared name would be wrong. Skip Framer/next metric placeholders
  // ("Inter Placeholder") — they are stand-ins, not the design face.
  function resolveRenderedFont(families) {
    if (!families.length) return "";
    for (const family of families) {
      if (GENERIC_FAMILIES.has(family.toLowerCase())) continue;
      if (isMetricPlaceholderFont(family)) continue;
      if (isFontAvailable(family)) return family;
    }
    // Nothing in the stack is installed/loaded — fall back to the page's
    // intended primary so we at least surface what it was reaching for.
    return resolvePrimaryFont(families);
  }

  function normalizeFontWeight(weight) {
    if (weight == null || weight === "") return 400;
    const value = String(weight).trim().toLowerCase();
    if (value === "normal") return 400;
    if (value === "bold") return 700;
    const parsed = parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : 400;
  }

  function getHeadingLevel(el) {
    const match = (el.tagName || "").match(/^H([1-6])$/i);
    return match ? parseInt(match[1], 10) : null;
  }

  function getAncestorHeadingLevel(el) {
    if (!el || typeof el.closest !== "function") return null;
    const heading = el.closest("h1, h2, h3, h4, h5, h6");
    return heading ? getHeadingLevel(heading) : null;
  }

  function getViewportVisibility(virtualRect, vh) {
    const visibleTop = Math.max(virtualRect.top, 0);
    const visibleBottom = Math.min(virtualRect.bottom, vh);
    const visibleHeight = Math.max(0, visibleBottom - visibleTop);
    const ratio = visibleHeight / Math.max(virtualRect.height, 1);
    return {
      viewportVisible: ratio >= 0.2,
      visibilityRatio: Math.min(1, ratio)
    };
  }

  // Harvest @font-face URLs for families we detected so the popup can load the
  // exact same files (self-hosted woff2 etc.) via in-page fetch + FontFace.
  // Keep MAX_FONT_FACE_DATA_BYTES in sync with MAX_FONT_PREVIEW_BYTES in
  // src/popup/fontPreview.js (classic inject cannot import that module).
  const MAX_FONT_FACE_DATA_BYTES = 2 * 1024 * 1024;
  const MAX_FONT_FACES = 48;
  const MAX_FONT_FACE_TOTAL_DATA_BYTES = 6 * 1024 * 1024;

  function estimateDataUrlBytes(dataUrl) {
    const raw = String(dataUrl || "");
    const match = raw.match(/^data:[^;,]+(;charset=[^;,]+)?(;base64)?,(.*)$/i);
    if (!match) return Infinity;
    const payload = match[3] || "";
    if (match[2]) {
      const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
      return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
    }
    try {
      return decodeURIComponent(payload).length;
    } catch (_err) {
      return payload.length;
    }
  }

  function collectFontFaces(neededFamilies) {
    const needed = new Set(
      [...(neededFamilies || [])]
        .map((f) => String(f || "").trim().toLowerCase())
        .filter(Boolean)
    );
    const faces = [];
    const seen = new Set();
    let totalDataBytes = 0;
    const fontFaceType =
      typeof CSSRule !== "undefined" && CSSRule.FONT_FACE_RULE != null
        ? CSSRule.FONT_FACE_RULE
        : 5;

    for (const sheet of document.styleSheets) {
      if (faces.length >= MAX_FONT_FACES) break;
      if (performance.now() - startedAt > maxMillis) break;
      let rules;
      try {
        rules = sheet.cssRules;
      } catch (_err) {
        continue;
      }
      if (!rules) continue;
      const baseHref = sheet.href || location.href;

      for (const rule of rules) {
        if (faces.length >= MAX_FONT_FACES) break;
        if (!rule || rule.type !== fontFaceType) continue;
        const style = rule.style;
        if (!style) continue;
        const family = String(style.getPropertyValue("font-family") || "")
          .trim()
          .replace(/^['"]|['"]$/g, "");
        if (!family) continue;
        if (needed.size && !needed.has(family.toLowerCase())) continue;

        const weightRaw = style.getPropertyValue("font-weight") || "400";
        const fontStyle = style.getPropertyValue("font-style") || "normal";
        const unicodeRange = style.getPropertyValue("unicode-range") || "";
        const src = style.getPropertyValue("src") || "";
        const urls = [];
        const urlRe = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
        let match;
        while ((match = urlRe.exec(src))) {
          urls.push(match[2].trim());
        }
        for (const rawUrl of urls) {
          if (!rawUrl || rawUrl.startsWith("blob:")) continue;
          let url = rawUrl;
          if (/^data:/i.test(rawUrl)) {
            // Skip huge inlined fonts so extraction payloads stay bounded.
            const dataBytes = estimateDataUrlBytes(rawUrl);
            if (dataBytes > MAX_FONT_FACE_DATA_BYTES) continue;
            if (totalDataBytes + dataBytes > MAX_FONT_FACE_TOTAL_DATA_BYTES) continue;
            totalDataBytes += dataBytes;
          } else {
            try {
              url = new URL(rawUrl, baseHref).href;
            } catch (_err) {
              continue;
            }
            if (!/^https?:/i.test(url)) continue;
          }
          const key = `${family.toLowerCase()}|${weightRaw}|${fontStyle}|${url}|${unicodeRange}`;
          if (seen.has(key)) continue;
          seen.add(key);
          faces.push({
            family,
            weight: weightRaw,
            style: fontStyle,
            url,
            unicodeRange
          });
        }
      }
    }
    return faces;
  }

  function collectFontTokens() {
    const tokens = [];
    const seen = new Set();
    const root = getComputedStyle(document.documentElement);
    const varNames = [
      "--font-family",
      "--font-sans",
      "--font-serif",
      "--font-mono",
      "--font-body",
      "--font-heading",
      "--font-display",
      "--font-ui",
      "--typography-font-family",
      "--default-font-family"
    ];

    for (const name of varNames) {
      const value = root.getPropertyValue(name).trim();
      if (!value) continue;
      const family = resolveRenderedFont(parseFontStack(value));
      const key = family.toLowerCase();
      if (!family || seen.has(key)) continue;
      seen.add(key);
      tokens.push({ family, source: name });
    }

    return tokens;
  }

  function getImportance(el, rect, sectionIndex, vh, contentZone) {
    const tag = el.tagName;
    const role = el.getAttribute("role") || "";
    const text = (el.innerText || "").slice(0, 80).toLowerCase();
    const inHero =
      sectionIndex === 0 ||
      rect.top < vh * 0.9 ||
      !!el.closest('[class*="hero" i], [id*="hero" i], main > section:first-of-type');

    if (contentZone === "product_demo") return 3;

    if (contentZone === "website_chrome" && inHero && (/^H[1-2]$/.test(tag) || (tag === "BUTTON" && rect.width > 72))) {
      return 100;
    }
    if (tag === "BUTTON" || role === "button") {
      if (contentZone === "website_chrome" && /sign up|free trial|get started|book now|try|start|join|subscribe|buy/.test(text)) {
        return 90;
      }
      return contentZone === "website_chrome" ? 60 : 40;
    }
    if (contentZone === "website_chrome" && el.closest('nav, [role="navigation"], header')) return 70;
    if (contentZone === "website_chrome" && (tag === "A" || role === "link")) return 60;
    if (el.closest('[class*="card" i], article, [class*="feature" i]')) return 30;
    if (/^P$|^H[3-6]$|^LI$|^TD$/.test(tag)) return 10;
    return 3;
  }

  const samples = [];
  const fontSamples = [];
  const gradientSamples = [];
  const fontTokens = collectFontTokens();
  const areaContributions = new Map();
  const sections = [];
  const seenPerSection = new Set();
  const panelHost =
    document.querySelector("[data-prism-panel-host]");
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxScroll = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0);
  const step = Math.max(Math.floor(vh * 0.72), 280);
  let scrollY = 0;
  let sectionIndex = 0;

  function splitBackgroundImageLayers(value) {
    if (!value || typeof value !== "string") return [];
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === "none") return [];
    const layers = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      if (ch === "(") depth += 1;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (ch === "," && depth === 0) {
        const part = trimmed.slice(start, i).trim();
        if (part) layers.push(part);
        start = i + 1;
      }
    }
    const last = trimmed.slice(start).trim();
    if (last) layers.push(last);
    return layers;
  }

  const props = [
    { js: "backgroundColor", css: "background-color" },
    { js: "color", css: "color" },
    { js: "borderTopColor", css: "border-top-color" },
    { js: "fill", css: "fill" },
    { js: "stroke", css: "stroke" }
  ];

  function parentBgLab(el) {
    let cur = el.parentElement;
    for (let i = 0; i < 8 && cur; i += 1) {
      const bg = rgbaFromCssColor(getComputedStyle(cur).backgroundColor);
      if (bg) return rgbToLab(bg);
      cur = cur.parentElement;
    }
    return { l: 100, a: 0, b: 0 };
  }

  // Queried once for the whole scan — re-running `querySelectorAll("*")` on
  // every virtual section (up to 25x) was wasting most of the time budget on
  // redundant full-tree traversal on large/hydrated pages instead of actual
  // sampling.
  const allNodes = collectScanNodes();

  // Tags that never paint visible colors/fonts. Skipping them avoids burning the
  // per-section element budget on <head> chrome (hundreds of <link>s) before
  // <body> content is reached — a common failure on news/marketing sites.
  const NON_VISUAL_TAGS = new Set([
    "HEAD",
    "SCRIPT",
    "STYLE",
    "LINK",
    "META",
    "NOSCRIPT",
    "TEMPLATE",
    "BR",
    "WBR",
    "SOURCE",
    "TRACK",
    "PARAM",
    "BASE",
    "TITLE"
  ]);

  function scanVirtualSection(virtualScrollY, sectionId, sectionIndex) {
    const nodes = allNodes;
    const limit = options.maxElementsPerSection || 1800;
    let count = 0;
    const pageScrollY = window.scrollY;
    // When we hit a display:none root, skip its descendants without paying for
    // getComputedStyle on each (consent modals, hidden menus, etc. can be 1k+ nodes).
    let skipDescendantsOf = null;

    for (const el of nodes) {
      if (performance.now() - startedAt > maxMillis) return;

      if (skipDescendantsOf) {
        if (skipDescendantsOf.contains(el)) continue;
        skipDescendantsOf = null;
      }

      // Never analyze Prism's own injected panel — its chrome (e.g. the host's
      // `system-ui` font and white background) would otherwise pollute results.
      if (panelHost && (el === panelHost || panelHost.contains(el))) continue;
      const rootNode = el.getRootNode?.();
      if (panelHost && rootNode && rootNode.host === panelHost) continue;

      if (NON_VISUAL_TAGS.has(el.tagName)) continue;

      const styles = getComputedStyle(el);
      if (styles.display === "none") {
        skipDescendantsOf = el;
        continue;
      }
      if (styles.visibility === "hidden") continue;
      if (Number(styles.opacity) < 0.05) continue;

      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      // Clip / 1×1 sr-only boxes still have non-zero rects; skip them so their
      // inherited body fonts (often "Times New Roman") don't enter the palette.
      if (isVisuallyHidden(el, styles, rect)) continue;
      if (rect.right < 0 || rect.left > vw) continue;

      const docTop = rect.top + pageScrollY;
      const docBottom = rect.bottom + pageScrollY;
      const virtualTop = docTop - virtualScrollY;
      const virtualBottom = docBottom - virtualScrollY;
      if (virtualBottom < 0 || virtualTop > vh) continue;

      // Count only elements that fall in this virtual band and could contribute
      // samples. Counting skipped/hidden nodes let early document chrome
      // (hidden consent modals, head metadata) exhaust the budget before any
      // visible brand UI was reached.
      count += 1;
      if (count > limit) break;

      const virtualRect = {
        top: virtualTop,
        bottom: virtualBottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height
      };

      const contentZone = detectContentZone(el);
      const importance = getImportance(el, virtualRect, sectionIndex, vh, contentZone);
      const dedupeKey = `${sectionId}:${el.tagName}:${Math.round(docTop)}:${Math.round(rect.left)}:${Math.round(rect.width)}`;

      for (const { js, css } of props) {
        if (isSyntax(el) && (js === "color" || js === "fill" || js === "stroke")) continue;
        // Default CSS `fill` on non-SVG nodes is black and invents huge false
        // samples on html/body/div. Only measure real SVG paint.
        if ((js === "fill" || js === "stroke") && el.tagName !== "SVG" && !el.closest("svg")) continue;

        const rgba = rgbaFromCssColor(styles.getPropertyValue(css) || styles[js]);
        if (!rgba) continue;

        const area = computeColorArea(el, styles, virtualRect, js);
        if (area <= 0) continue;

        const hex = toHex(rgba);
        const areaSourceType = AREA_SOURCE_LABEL[js] || js;
        const contribKey = `${hex}:${areaSourceType}`;
        const existing = areaContributions.get(contribKey) || { hex, sourceType: areaSourceType, area: 0, count: 0 };
        existing.area += area;
        existing.count += 1;
        areaContributions.set(contribKey, existing);

        const context = getContext(el, js);
        const sourceCategory = classifySource(el, virtualRect, sectionIndex, vh, js, context, contentZone);
        const brandWeight = SOURCE_WEIGHT[sourceCategory] || SOURCE_WEIGHT.default;
        const propImportance = js === "borderTopColor" ? 3 : importance;
        const weightedImportance = propImportance * brandWeight;
        const lab = rgbToLab(rgba);
        const contrast = Math.min(1, deltaE(lab, parentBgLab(el)) / 55);
        const onceKey = `${dedupeKey}:${context}:${toHex(rgba)}`;
        if (seenPerSection.has(onceKey)) continue;
        seenPerSection.add(onceKey);

        samples.push({
          hex,
          rgb: { r: rgba.r, g: rgba.g, b: rgba.b },
          hsl: toHsl(rgba),
          area,
          areaSourceType,
          importance: weightedImportance,
          rawImportance: propImportance,
          brandWeight,
          sourceCategory,
          contentZone,
          sectionId,
          context,
          contrast
        });
      }

      // CSS gradients (background-image) — collected separately from solid fills.
      const bgImage = styles.backgroundImage || "";
      if (bgImage && bgImage !== "none" && /gradient/i.test(bgImage)) {
        const gradientArea = virtualRect.width * virtualRect.height;
        if (gradientArea >= 2500) {
          const gradientSource = classifySource(
            el,
            virtualRect,
            sectionIndex,
            vh,
            "backgroundColor",
            "surface",
            contentZone
          );
          const gradientWeight = SOURCE_WEIGHT[gradientSource] || SOURCE_WEIGHT.default;
          const gradientImportance = importance * gradientWeight;
          for (const layer of splitBackgroundImageLayers(bgImage)) {
            if (!/(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(layer)) continue;
            if (/^url\(/i.test(layer)) continue;
            const gradKey = `${dedupeKey}:gradient:${layer.slice(0, 120)}`;
            if (seenPerSection.has(gradKey)) continue;
            seenPerSection.add(gradKey);
            gradientSamples.push({
              css: layer.trim(),
              area: gradientArea,
              importance: gradientImportance,
              sourceCategory: gradientSource,
              contentZone,
              sectionId
            });
          }
        }
      }

      if (isSyntax(el)) continue;

      const textArea = measureTextArea(el, styles);
      if (textArea <= 0) continue;

      const family = resolveRenderedFont(parseFontStack(styles.fontFamily));
      if (!family) continue;

      const textContext = getContext(el, "color");
      const fontOnceKey = `${dedupeKey}:font`;
      if (seenPerSection.has(fontOnceKey)) continue;
      seenPerSection.add(fontOnceKey);

      const fontSourceCategory = classifySource(
        el,
        virtualRect,
        sectionIndex,
        vh,
        "color",
        textContext,
        contentZone
      );
      const fontBrandWeight = SOURCE_WEIGHT[fontSourceCategory] || SOURCE_WEIGHT.default;

      // Display fonts are often applied to inline accents inside a heading
      // (e.g. an <em> styled with a serif inside an <h1>). Such text is not a
      // heading *tag*, so without this it scores like low-priority body copy
      // and gets dropped from the curated set. Treat it as the heading it lives
      // in so its distinct family surfaces.
      const ownHeadingLevel = getHeadingLevel(el);
      const headingLevel = ownHeadingLevel || getAncestorHeadingLevel(el);
      const fontContext = headingLevel ? "heading" : textContext;

      let fontImportance = getImportance(el, virtualRect, sectionIndex, vh, contentZone);
      if (headingLevel && !ownHeadingLevel) {
        const headingFloor = headingLevel <= 2 ? 60 : headingLevel <= 4 ? 10 : 3;
        fontImportance = Math.max(fontImportance, headingFloor);
      }
      const weightedFontImportance = fontImportance * fontBrandWeight;
      const visibility = getViewportVisibility(virtualRect, vh);
      const textLength = (el.textContent || "").trim().length;

      fontSamples.push({
        family,
        stack: styles.fontFamily,
        fontSize: parsePx(styles.fontSize) || 16,
        weight: normalizeFontWeight(styles.fontWeight),
        style: styles.fontStyle || "normal",
        textLength,
        headingLevel,
        viewportVisible: visibility.viewportVisible,
        visibilityRatio: visibility.visibilityRatio,
        area: textArea,
        importance: weightedFontImportance,
        rawImportance: fontImportance,
        brandWeight: fontBrandWeight,
        sourceCategory: fontSourceCategory,
        contentZone,
        sectionId,
        context: fontContext
      });
    }
  }

  while (scrollY <= maxScroll && performance.now() - startedAt < maxMillis * 0.92) {
    const sectionId = `section-${sectionIndex}`;
    const startY = scrollY;
    const endY = Math.min(scrollY + vh, maxScroll);
    sections.push({ sectionId, startY, endY });
    seenPerSection.clear();
    scanVirtualSection(scrollY, sectionId, sectionIndex);

    if (scrollY + vh >= maxScroll) break;
    scrollY += step;
    sectionIndex += 1;
    if (sectionIndex > 25) break;
  }

  const detectedFamilies = new Set();
  for (const sample of fontSamples) {
    if (sample?.family) detectedFamilies.add(sample.family);
  }

  return {
    sampledElements: samples.length,
    sectionCount: sections.length,
    sections,
    samples,
    fontSamples,
    fontTokens,
    fontFaces: collectFontFaces(detectedFamilies),
    gradients: gradientSamples,
    areaContributions: [...areaContributions.values()]
      .map((c) => ({ hex: c.hex, sourceType: c.sourceType, area: Math.round(c.area), count: c.count }))
      .sort((a, b) => b.area - a.area)
  };
};
