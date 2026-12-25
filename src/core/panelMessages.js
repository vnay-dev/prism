/**
 * Helpers for the in-page panel iframe ↔ content-script protocol.
 *
 * Classic injected scripts (`togglePanel.js`) cannot import this module, so
 * they inline the same type names and token shape. `tests/panelMessages.test.js`
 * fails if those copies diverge.
 *
 * Trust model:
 * - The content script creates a MessageChannel and transfers one port to each
 *   extension iframe.
 * - Bind tokens are registered by the content script and verified by extension
 *   pages through the service worker. Host-page scripts cannot read transferred
 *   ports or call `chrome.runtime`.
 * - After bind, control traffic stays on the port and never uses
 *   `window.postMessage(..., "*")`.
 */

export const PANEL_BIND_MESSAGE_TYPE = "prism-panel-bind";
export const PANEL_BOUND_MESSAGE_TYPE = "prism-panel-bound";
export const PANEL_SESSION_BIND_TYPE = "prism-panel-session-bind";
export const PANEL_SESSION_VERIFY_TYPE = "prism-panel-session-verify";

export const PANEL_HOST_MESSAGE_TYPES = Object.freeze([
  "prism-close",
  "prism-drag-start",
  "prism-drag-move",
  "prism-drag-end",
  "prism-resize",
  "prism-color-picker-open",
  "prism-color-picker-close"
]);

export const PANEL_CHILD_MESSAGE_TYPES = Object.freeze([
  "prism-request-resize",
  "prism-color-picker-input",
  "prism-color-picker-commit",
  "prism-color-picker-closed"
]);

const PANEL_SESSION_TOKEN_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isPanelSessionToken(token) {
  return typeof token === "string" && PANEL_SESSION_TOKEN_RE.test(token);
}

export function isPanelBindMessage(data) {
  return Boolean(
    data &&
      data.type === PANEL_BIND_MESSAGE_TYPE &&
      isPanelSessionToken(data.token) &&
      typeof data.role === "string" &&
      data.role
  );
}

export function isKnownHostMessageType(type) {
  return typeof type === "string" && PANEL_HOST_MESSAGE_TYPES.includes(type);
}

export function isKnownChildMessageType(type) {
  return typeof type === "string" && PANEL_CHILD_MESSAGE_TYPES.includes(type);
}

export function isExtensionPageSender(sender, runtimeId) {
  if (!runtimeId || typeof runtimeId !== "string") return false;
  if (!sender || sender.id !== runtimeId) return false;
  const url = typeof sender.url === "string" ? sender.url : "";
  return url.startsWith(`chrome-extension://${runtimeId}/`);
}

export function isContentScriptSender(sender, runtimeId) {
  if (!runtimeId || typeof runtimeId !== "string") return false;
  if (!sender || sender.id !== runtimeId) return false;
  if (!Number.isInteger(sender.tab?.id) || sender.tab.id <= 0) return false;
  const url = typeof sender.url === "string" ? sender.url : "";
  return Boolean(url) && !url.startsWith("chrome-extension://");
}

/**
 * Host-side gate for messages arriving on a bound panel port.
 * @param {{ type?: string } | null | undefined} data
 */
export function shouldAcceptHostPanelMessage(data) {
  return isKnownHostMessageType(data?.type);
}

/**
 * Embedded popup gate for messages arriving on a bound panel port.
 * @param {{ type?: string } | null | undefined} data
 */
export function shouldAcceptChildPanelMessage(data) {
  return isKnownChildMessageType(data?.type);
}
