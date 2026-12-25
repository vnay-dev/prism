/**
 * Copy text with a legacy fallback.
 *
 * The in-page panel is a cross-origin iframe. Host pages can disable
 * `clipboard-write` through Permissions Policy, which makes
 * `navigator.clipboard.writeText` reject with the crbug.com/414348233 error.
 * `writeText` also rejects when the iframe lost focus or transient user
 * activation expired during async work. Chrome still allows
 * `execCommand("copy")` in those cases.
 */
export async function copyTextToClipboard(text) {
  const value = String(text ?? "");
  if (!value) return false;

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }

  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = value;
  area.setAttribute("readonly", "");
  area.setAttribute("aria-hidden", "true");
  area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;";
  const previousFocus = document.activeElement;
  try {
    document.body.appendChild(area);
    area.focus({ preventScroll: true });
    area.select();
    return Boolean(document.execCommand?.("copy"));
  } catch {
    return false;
  } finally {
    area.remove();
    try {
      previousFocus?.focus?.({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
}
