/**
 * Hover type inspector for the Fonts tab.
 * Hovering text on the page highlights it (same pink as font highlight) and
 * shows a small tooltip: family, size, weight, line height, letter spacing, color.
 *
 * - The Prism panel backdrop covers the page, so hit-testing uses coordinates
 *   from document-level mouse events and `elementsFromPoint`, never the target.
 * - One rAF-throttled lookup per frame; no tree walks, no observers.
 * - All listeners use one AbortController; UI lives in a closed Shadow DOM host
 *   owned by this script (never `data-prism-panel-host`, which means "the panel").
 */
(function initPrismFontInspect() {
  const STATE_KEY = "__prismFontInspectState";
  const HOST_ATTR = "data-prism-font-inspect";
  const STYLE_ID = "prism-font-inspect-style";
  const HIGHLIGHT_NAME = "prism-font-inspect";
  const HIGHLIGHT_BG = "rgba(186, 64, 147, 0.24)";
  const MAX_STACK_DEPTH = 8;
  const HIT_SLOP_PX = 1;
  const PANEL_SLOP_PX = 2;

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

  const NON_TEXT_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TITLE"]);

  const WEIGHT_NAMES = {
    100: "Thin",
    200: "Extra Light",
    300: "Light",
    400: "Regular",
    500: "Medium",
    600: "Semibold",
    700: "Bold",
    800: "Extra Bold",
    900: "Black"
  };

  function supportsHighlightApi() {
    return typeof CSS !== "undefined" && typeof CSS.highlights !== "undefined" && typeof Highlight === "function";
  }

  // ---- font / color helpers -------------------------------------------------

  function parseFontStack(fontFamily) {
    return String(fontFamily || "")
      .split(",")
      .map((part) => part.trim().replace(/^['"]|['"]$/g, ""))
      .filter(Boolean);
  }

  function isMetricPlaceholder(family) {
    const key = family.trim().toLowerCase();
    return key.endsWith(" placeholder") || key.endsWith(" fallback");
  }

  const BASELINES = ["monospace", "sans-serif", "serif"];
  const PROBE_TEXT = "mmmmmmmmmmlliWWWaaaggg0123456789";
  let fontCtx = null;
  let baselineWidths = null;
  const availability = new Map();

  function isFontAvailable(family) {
    const key = family.toLowerCase();
    if (GENERIC_FAMILIES.has(key)) return true;
    if (availability.has(key)) return true;
    try {
      if (!fontCtx) {
        fontCtx = document.createElement("canvas").getContext("2d");
        if (!fontCtx) return true;
        baselineWidths = {};
        for (const base of BASELINES) {
          fontCtx.font = `72px ${base}`;
          baselineWidths[base] = fontCtx.measureText(PROBE_TEXT).width;
        }
      }
      const escaped = family.replace(/(['"\\])/g, "\\$1");
      for (const base of BASELINES) {
        fontCtx.font = `72px "${escaped}", ${base}`;
        if (fontCtx.measureText(PROBE_TEXT).width !== baselineWidths[base]) {
          availability.set(key, true);
          return true;
        }
      }
    } catch {
      return true;
    }
    return false;
  }

  function renderedFamily(fontFamily) {
    const stack = parseFontStack(fontFamily);
    for (const family of stack) {
      if (GENERIC_FAMILIES.has(family.toLowerCase()) || isMetricPlaceholder(family)) continue;
      if (isFontAvailable(family)) return family;
    }
    return stack.find((family) => !isMetricPlaceholder(family)) || stack[0] || "—";
  }

  let colorCtx = null;
  function formatColor(value) {
    const raw = String(value || "").trim();
    if (!raw) return { label: "—", css: "transparent" };
    try {
      colorCtx ||= document.createElement("canvas").getContext("2d");
      if (colorCtx) {
        colorCtx.fillStyle = "#000000";
        colorCtx.fillStyle = raw;
        const normalized = String(colorCtx.fillStyle);
        return {
          label: normalized.startsWith("#") ? normalized.toUpperCase() : normalized,
          css: raw
        };
      }
    } catch {
      /* fall through */
    }
    return { label: raw, css: raw };
  }

  function trimNumber(n) {
    return String(Math.round(n * 100) / 100);
  }

  function formatLength(value, { zeroLabel = "0" } = {}) {
    const raw = String(value || "").trim();
    if (!raw || raw === "normal") return raw === "normal" ? "normal" : zeroLabel;
    const px = parseFloat(raw);
    if (!Number.isFinite(px)) return raw;
    return px === 0 ? zeroLabel : `${trimNumber(px)}px`;
  }

  function describe(el) {
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    const lh = parseFloat(s.lineHeight);
    let lineHeight = "normal";
    if (Number.isFinite(lh)) {
      lineHeight = Number.isFinite(size) && size > 0 ? `${trimNumber(lh)}px (${trimNumber(lh / size)})` : `${trimNumber(lh)}px`;
    }
    const weightNum = Math.round(Number(s.fontWeight));
    const weightName = WEIGHT_NAMES[Math.round(weightNum / 100) * 100];
    return {
      family: renderedFamily(s.fontFamily),
      size: Number.isFinite(size) ? `${trimNumber(size)}px` : s.fontSize,
      weight: Number.isFinite(weightNum) ? (weightName ? `${weightNum} · ${weightName}` : String(weightNum)) : s.fontWeight,
      lineHeight,
      letterSpacing: formatLength(s.letterSpacing),
      color: formatColor(s.color)
    };
  }

  // ---- hit testing ----------------------------------------------------------

  function isOwnElement(el) {
    return Boolean(el?.closest?.(`[data-prism-panel-host], [${HOST_ATTR}]`));
  }

  function insidePanel(x, y) {
    let rects = [];
    try {
      rects = window.__prismPanelBounds?.() || [];
    } catch {
      rects = [];
    }
    return rects.some(
      (r) =>
        x >= r.left - PANEL_SLOP_PX &&
        x <= r.right + PANEL_SLOP_PX &&
        y >= r.top - PANEL_SLOP_PX &&
        y <= r.bottom + PANEL_SLOP_PX
    );
  }

  /** The text node directly under (x, y), skipping Prism's own overlay layers. */
  function textNodeAtPoint(x, y) {
    if (insidePanel(x, y)) return null;
    let stack;
    try {
      stack = document.elementsFromPoint(x, y);
    } catch {
      return null;
    }
    let seen = 0;
    for (const el of stack) {
      if (isOwnElement(el)) continue;
      if (seen >= MAX_STACK_DEPTH) break;
      seen += 1;
      if (NON_TEXT_TAGS.has(el.tagName)) continue;
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (
            x >= rect.left - HIT_SLOP_PX &&
            x <= rect.right + HIT_SLOP_PX &&
            y >= rect.top - HIT_SLOP_PX &&
            y <= rect.bottom + HIT_SLOP_PX
          ) {
            return { node, element: el, range };
          }
        }
      }
    }
    return null;
  }

  // ---- UI -------------------------------------------------------------------

  const TOOLTIP_CSS = `
    :host { all: initial; }
    .layer { position: fixed; inset: 0; pointer-events: none; }
    .box {
      position: fixed;
      background: ${HIGHLIGHT_BG};
      border-radius: 2px;
    }
    .tip {
      position: fixed;
      left: 0;
      top: 0;
      display: none;
      min-width: 168px;
      max-width: 260px;
      padding: 8px 10px;
      border-radius: 6px;
      background: #12141c;
      color: #f5f7fb;
      font: 500 11px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08);
    }
    .tip.is-visible { display: block; }
    .tip .family { font-weight: 600; }
    .family {
      margin: 0 0 8px;
      font-size: 13px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 4px 0;
    }
    .label { color: rgba(245, 247, 251, 0.62); }
    .value {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.4);
    }
  `;

  function createUi() {
    const host = document.createElement("div");
    host.setAttribute(HOST_ATTR, "1");
    host.style.cssText =
      "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block;";
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = TOOLTIP_CSS;
    const layer = document.createElement("div");
    layer.className = "layer";
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.setAttribute("role", "tooltip");
    root.append(style, layer, tip);
    document.documentElement.appendChild(host);
    return { host, layer, tip };
  }

  function ensureHighlightStyle() {
    if (!supportsHighlightApi() || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `::highlight(${HIGHLIGHT_NAME}) { background-color: ${HIGHLIGHT_BG}; color: inherit; }`;
    (document.head || document.documentElement).appendChild(style);
  }

  function row(label, valueNode) {
    const wrap = document.createElement("div");
    wrap.className = "row";
    const l = document.createElement("span");
    l.className = "label";
    l.textContent = label;
    const v = document.createElement("span");
    v.className = "value";
    v.append(valueNode);
    wrap.append(l, v);
    return wrap;
  }

  function text(value) {
    return document.createTextNode(value);
  }

  function renderTip(tip, info) {
    const family = document.createElement("p");
    family.className = "family";
    family.textContent = info.family;
    family.title = info.family;

    const colorValue = document.createDocumentFragment();
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = info.color.css;
    colorValue.append(dot, text(info.color.label));

    tip.replaceChildren(
      family,
      row("Size", text(info.size)),
      row("Weight", text(info.weight)),
      row("Line height", text(info.lineHeight)),
      row("Letter spacing", text(info.letterSpacing)),
      row("Color", colorValue)
    );
  }

  function placeTip(tip, x, y) {
    const gap = 14;
    const margin = 8;
    tip.classList.add("is-visible");
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = x + gap;
    let top = y + gap;
    if (left + w + margin > window.innerWidth) left = Math.max(margin, x - gap - w);
    if (top + h + margin > window.innerHeight) top = Math.max(margin, y - gap - h);
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  // ---- session --------------------------------------------------------------

  function clearHighlight(state) {
    if (supportsHighlightApi()) CSS.highlights.delete(HIGHLIGHT_NAME);
    state.ui.layer.replaceChildren();
  }

  function paintHighlight(state, range) {
    if (supportsHighlightApi()) {
      CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(range));
      return;
    }
    // Fallback: paint client rects in our own layer.
    const boxes = [];
    for (const rect of range.getClientRects()) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      const box = document.createElement("div");
      box.className = "box";
      box.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`;
      boxes.push(box);
    }
    state.ui.layer.replaceChildren(...boxes);
  }

  function hide(state) {
    state.current = null;
    clearHighlight(state);
    state.ui.tip.classList.remove("is-visible");
  }

  function update(state) {
    state.frame = 0;
    if (document.hidden || !state.pointer) {
      hide(state);
      return;
    }
    const { x, y } = state.pointer;
    const hit = textNodeAtPoint(x, y);
    if (!hit) {
      hide(state);
      return;
    }
    if (state.current !== hit.node) {
      state.current = hit.node;
      paintHighlight(state, hit.range);
      renderTip(state.ui.tip, describe(hit.element));
    }
    placeTip(state.ui.tip, x, y);
  }

  function schedule(state) {
    if (state.frame) return;
    state.frame = requestAnimationFrame(() => update(state));
  }

  function stop() {
    const state = window[STATE_KEY];
    if (!state) return;
    window[STATE_KEY] = null;
    state.abort.abort();
    if (state.frame) cancelAnimationFrame(state.frame);
    if (supportsHighlightApi()) CSS.highlights.delete(HIGHLIGHT_NAME);
    state.ui.host.remove();
    document.getElementById(STYLE_ID)?.remove();
  }

  function start() {
    if (window[STATE_KEY]) return { active: true };
    ensureHighlightStyle();

    const state = {
      abort: new AbortController(),
      ui: createUi(),
      pointer: null,
      current: null,
      frame: 0
    };
    window[STATE_KEY] = state;
    const opts = { capture: true, passive: true, signal: state.abort.signal };

    document.addEventListener(
      "mousemove",
      (event) => {
        // Panel closed out from under us (teardown paths we don't control).
        if (!document.querySelector("[data-prism-panel-host]")) {
          stop();
          return;
        }
        state.pointer = { x: event.clientX, y: event.clientY };
        schedule(state);
      },
      opts
    );
    // Leaving the window or entering the panel iframe: no more mousemoves reach us.
    document.addEventListener(
      "mouseout",
      (event) => {
        if (event.relatedTarget && !insidePanel(event.clientX, event.clientY)) return;
        state.pointer = null;
        schedule(state);
      },
      opts
    );
    document.addEventListener(
      "scroll",
      () => {
        state.pointer = null;
        schedule(state);
      },
      opts
    );
    document.addEventListener("visibilitychange", () => schedule(state), opts);
    window.addEventListener("blur", () => {
      state.pointer = null;
      schedule(state);
    }, { signal: state.abort.signal });

    return { active: true };
  }

  window.__prismStartFontInspect = start;
  window.__prismClearFontInspect = function prismClearFontInspect() {
    stop();
    return { cleared: true };
  };

  // Re-injection replaces any previous session.
  stop();
})();
