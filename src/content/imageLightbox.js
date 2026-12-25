/**
 * Full-viewport image lightbox on the host page (not inside the Prism panel).
 * Shows only the image + a close control anchored just above the image.
 */
(function initPrismImageLightbox() {
  const ROOT_ID = "prism-image-lightbox";
  const STYLE_ID = "prism-image-lightbox-style";

  function ensureStyles() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      document.documentElement.appendChild(style);
    }
    // Keep a clear inset from the browser chrome so tall images never edge-flush,
    // and reserve a row above the image for the close control.
    style.textContent = `
      #${ROOT_ID} {
        --prism-lightbox-inset: 56px;
        --prism-lightbox-close-size: 36px;
        --prism-lightbox-close-gap: 10px;
        --prism-lightbox-radius: 8px;
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: var(--prism-lightbox-inset);
        box-sizing: border-box;
        background: rgba(10, 12, 18, 0.72);
        cursor: default;
      }
      #${ROOT_ID} .prism-lightbox-stage {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: var(--prism-lightbox-close-gap);
        max-width: min(100%, calc(100vw - (var(--prism-lightbox-inset) * 2)));
        max-height: calc(100vh - (var(--prism-lightbox-inset) * 2));
        box-sizing: border-box;
        cursor: default;
      }
      #${ROOT_ID} .prism-lightbox-close {
        /* Reset aggressively — host page button rules often shift the icon. */
        all: unset;
        box-sizing: border-box;
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--prism-lightbox-close-size);
        height: var(--prism-lightbox-close-size);
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: var(--prism-lightbox-radius);
        background: rgba(253, 253, 253, 0.95);
        color: #1c1c1c;
        cursor: pointer;
        line-height: 0;
        font-size: 0;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
      }
      #${ROOT_ID} .prism-lightbox-close:hover {
        background: #fdfdfd;
      }
      #${ROOT_ID} .prism-lightbox-close:focus,
      #${ROOT_ID} .prism-lightbox-close:focus-visible {
        outline: none;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
      }
      #${ROOT_ID} .prism-lightbox-close svg {
        display: block;
        width: 16px;
        height: 16px;
        margin: 0;
        flex: 0 0 auto;
        pointer-events: none;
      }
      #${ROOT_ID} .prism-lightbox-image {
        display: block;
        flex: 0 1 auto;
        max-width: 100%;
        max-height: calc(
          100vh
          - (var(--prism-lightbox-inset) * 2)
          - var(--prism-lightbox-close-size)
          - var(--prism-lightbox-close-gap)
        );
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: var(--prism-lightbox-radius);
        box-shadow: 0 16px 48px rgba(0, 0, 0, 0.35);
        background: transparent;
      }
    `;
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      window.__prismCloseImageLightbox();
    }
  }

  function notifyLightboxClosed() {
    try {
      chrome?.runtime?.sendMessage?.(
        { type: "prism-image-lightbox-closed" },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch {
      /* popup may be closed */
    }
  }

  window.__prismCloseImageLightbox = function closePrismImageLightbox(options = {}) {
    const root = document.getElementById(ROOT_ID);
    const wasOpen = Boolean(root);
    if (root) root.remove();
    document.removeEventListener("keydown", onKeyDown, true);
    if (wasOpen && options.notify !== false) {
      notifyLightboxClosed();
    }
    return { closed: wasOpen };
  };

  function normalizeLightboxUrl(raw) {
    if (!raw || typeof raw !== "string") return null;
    try {
      const parsed = new URL(raw);
      if (!["http:", "https:", "data:", "blob:"].includes(parsed.protocol)) return null;
      return parsed.href;
    } catch {
      return null;
    }
  }

  window.__prismOpenImageLightbox = function openPrismImageLightbox(url) {
    const safeUrl = normalizeLightboxUrl(url);
    if (!safeUrl) return { ok: false };
    // Replace without notifying — opening a new preview isn't a user dismiss.
    window.__prismCloseImageLightbox({ notify: false });
    ensureStyles();

    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Image preview");

    const stage = document.createElement("div");
    stage.className = "prism-lightbox-stage";
    stage.addEventListener("click", (event) => event.stopPropagation());

    const img = document.createElement("img");
    img.className = "prism-lightbox-image";
    img.src = safeUrl;
    img.alt = "";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "prism-lightbox-close";
    closeBtn.setAttribute("aria-label", "Close preview");
    closeBtn.title = "Close";
    closeBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"/></svg>';
    closeBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      window.__prismCloseImageLightbox();
    });

    root.addEventListener("click", () => {
      window.__prismCloseImageLightbox();
    });

    stage.append(closeBtn, img);
    root.appendChild(stage);
    document.documentElement.appendChild(root);
    document.addEventListener("keydown", onKeyDown, true);
    return { ok: true };
  };
})();
