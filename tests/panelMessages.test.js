import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PANEL_BIND_MESSAGE_TYPE,
  PANEL_BOUND_MESSAGE_TYPE,
  PANEL_CHILD_MESSAGE_TYPES,
  PANEL_HOST_MESSAGE_TYPES,
  PANEL_SESSION_BIND_TYPE,
  PANEL_SESSION_VERIFY_TYPE,
  isContentScriptSender,
  isExtensionPageSender,
  isKnownChildMessageType,
  isKnownHostMessageType,
  isPanelBindMessage,
  isPanelSessionToken,
  shouldAcceptChildPanelMessage,
  shouldAcceptHostPanelMessage
} from "../src/core/panelMessages.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const TOKEN = "123e4567-e89b-42d3-a456-426614174000";

function parseTogglePanelHostTypes(source) {
  const match = source.match(
    /HOST_MESSAGE_TYPES\s*=\s*new Set\(\[\s*([\s\S]*?)\]\s*\)/
  );
  assert.ok(match, "togglePanel.js must declare HOST_MESSAGE_TYPES = new Set([...])");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

test("panel session tokens must be UUID shaped", () => {
  assert.equal(isPanelSessionToken(TOKEN), true);
  assert.equal(isPanelSessionToken("not-a-token"), false);
  assert.equal(isPanelSessionToken(""), false);
  assert.equal(isPanelSessionToken(null), false);
});

test("bind messages require type, token, and role", () => {
  assert.equal(
    isPanelBindMessage({ type: PANEL_BIND_MESSAGE_TYPE, token: TOKEN, role: "panel" }),
    true
  );
  assert.equal(
    isPanelBindMessage({ type: PANEL_BIND_MESSAGE_TYPE, token: "nope", role: "panel" }),
    false
  );
  assert.equal(isPanelBindMessage({ type: "prism-resize", token: TOKEN, role: "panel" }), false);
});

test("panel message type allowlists stay narrow", () => {
  assert.equal(isKnownHostMessageType("prism-close"), true);
  assert.equal(isKnownHostMessageType("prism-resize"), true);
  assert.equal(isKnownHostMessageType("prism-request-resize"), false);
  assert.equal(isKnownChildMessageType("prism-request-resize"), true);
  assert.equal(isKnownChildMessageType("prism-close"), false);
});

test("togglePanel.js host allowlist stays in parity with PANEL_HOST_MESSAGE_TYPES", () => {
  const source = readFileSync(join(root, "src/content/togglePanel.js"), "utf8");
  const fromToggle = parseTogglePanelHostTypes(source).sort();
  const fromModule = [...PANEL_HOST_MESSAGE_TYPES].sort();
  assert.deepEqual(
    fromToggle,
    fromModule,
    "Update both togglePanel.js HOST_MESSAGE_TYPES and panelMessages.js PANEL_HOST_MESSAGE_TYPES together"
  );
  assert.match(
    source,
    /Keep in sync with PANEL_HOST_MESSAGE_TYPES/,
    "togglePanel should document the parity requirement"
  );
});

test("togglePanel.js inlines the bind protocol constants", () => {
  const source = readFileSync(join(root, "src/content/togglePanel.js"), "utf8");
  assert.match(source, new RegExp(`"${PANEL_BIND_MESSAGE_TYPE}"`));
  assert.match(source, new RegExp(`"${PANEL_BOUND_MESSAGE_TYPE}"`));
  assert.match(source, new RegExp(`"${PANEL_SESSION_BIND_TYPE}"`));
  assert.match(source, /new MessageChannel\(/);
  assert.doesNotMatch(source, /postMessage\([^)]*,\s*"\*"\)/);
});

test("embedded UI no longer broadcasts panel traffic with targetOrigin *", () => {
  const app = readFileSync(join(root, "src/popup/App.js"), "utf8");
  const picker = readFileSync(join(root, "src/popup/colorPickerFrame.js"), "utf8");
  assert.doesNotMatch(app, /postMessage\([^)]*,\s*"\*"\)/);
  assert.doesNotMatch(picker, /postMessage\([^)]*,\s*"\*"\)/);
  assert.match(app, /PANEL_SESSION_VERIFY_TYPE/);
  assert.match(picker, /PANEL_SESSION_VERIFY_TYPE/);
  assert.match(app, /event\.ports/);
  assert.match(picker, /event\.ports/);
});

test("shouldAcceptHostPanelMessage enforces type only on a bound port payload", () => {
  assert.equal(shouldAcceptHostPanelMessage({ type: "prism-close" }), true);
  assert.equal(shouldAcceptHostPanelMessage({ type: "prism-resize" }), true);
  assert.equal(shouldAcceptHostPanelMessage({ type: "prism-request-resize" }), false);
  assert.equal(shouldAcceptHostPanelMessage({ type: "prism-evil" }), false);
});

test("shouldAcceptChildPanelMessage enforces type only on a bound port payload", () => {
  assert.equal(shouldAcceptChildPanelMessage({ type: "prism-request-resize" }), true);
  assert.equal(shouldAcceptChildPanelMessage({ type: "prism-close" }), false);
  assert.deepEqual(
    [...PANEL_CHILD_MESSAGE_TYPES],
    [
      "prism-request-resize",
      "prism-color-picker-input",
      "prism-color-picker-commit",
      "prism-color-picker-closed"
    ]
  );
});

test("session sender helpers distinguish content scripts from extension pages", () => {
  const runtimeId = "abcdefghijklmnopqrstuvwxyzabcdef";
  assert.equal(
    isContentScriptSender(
      { id: runtimeId, url: "https://example.com/app", tab: { id: 7 } },
      runtimeId
    ),
    true
  );
  assert.equal(
    isContentScriptSender(
      {
        id: runtimeId,
        url: `chrome-extension://${runtimeId}/src/popup/index.html`,
        tab: { id: 7 }
      },
      runtimeId
    ),
    false
  );
  assert.equal(
    isExtensionPageSender(
      {
        id: runtimeId,
        url: `chrome-extension://${runtimeId}/src/popup/index.html`,
        tab: { id: 7 }
      },
      runtimeId
    ),
    true
  );
  assert.equal(
    isExtensionPageSender({ id: runtimeId, url: "https://example.com/app" }, runtimeId),
    false
  );
  assert.equal(PANEL_SESSION_VERIFY_TYPE, "prism-panel-session-verify");
});
