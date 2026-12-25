import test from "node:test";
import assert from "node:assert/strict";
import { copyTextToClipboard } from "../src/popup/clipboardText.js";
import { copyPaletteCss } from "../src/popup/exportPaletteCss.js";
import {
  COPY_BANNER_TITLE,
  ERROR_MESSAGES,
  copyFailureMessage,
  isClipboardWriteError
} from "../src/popup/errors.js";

const POLICY_ERROR =
  "Failed to execute 'writeText' on 'Clipboard': The Clipboard API has been blocked because of a permissions policy applied to the current document. See https://crbug.com/414348233 for more details.";

function defineGlobal(name, value) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value
  });
}

function installClipboardDom({ writeText, execResult = true } = {}) {
  const previous = {
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
    document: Object.getOwnPropertyDescriptor(globalThis, "document")
  };

  const created = [];
  const body = {
    appendChild(node) {
      created.push(node);
    }
  };

  defineGlobal("navigator", {
    clipboard: writeText
      ? {
          writeText
        }
      : undefined
  });

  defineGlobal("document", {
    activeElement: {
      focus() {}
    },
    body,
    createElement() {
      return {
        value: "",
        style: {},
        setAttribute() {},
        focus() {},
        select() {},
        remove() {
          this.removed = true;
        }
      };
    },
    execCommand(command) {
      assert.equal(command, "copy");
      return execResult;
    }
  });

  return {
    created,
    restore() {
      if (previous.navigator) Object.defineProperty(globalThis, "navigator", previous.navigator);
      else delete globalThis.navigator;
      if (previous.document) Object.defineProperty(globalThis, "document", previous.document);
      else delete globalThis.document;
    }
  };
}

test("copyTextToClipboard uses writeText when the Clipboard API succeeds", async () => {
  const writes = [];
  const env = installClipboardDom({
    writeText: async (value) => {
      writes.push(value);
    }
  });

  try {
    assert.equal(await copyTextToClipboard("--color-accent: #BA4093;"), true);
    assert.deepEqual(writes, ["--color-accent: #BA4093;"]);
    assert.equal(env.created.length, 0);
  } finally {
    env.restore();
  }
});

test("copyTextToClipboard falls back to execCommand when Permissions Policy blocks writeText", async () => {
  const env = installClipboardDom({
    writeText: async () => {
      throw new DOMException(POLICY_ERROR, "NotAllowedError");
    },
    execResult: true
  });

  try {
    assert.equal(await copyTextToClipboard(":root { --color-text: #111111; }"), true);
    assert.equal(env.created.length, 1);
    assert.equal(env.created[0].value, ":root { --color-text: #111111; }");
    assert.equal(env.created[0].removed, true);
  } finally {
    env.restore();
  }
});

test("copyTextToClipboard returns false when both clipboard paths fail", async () => {
  const env = installClipboardDom({
    writeText: async () => {
      throw new DOMException(POLICY_ERROR, "NotAllowedError");
    },
    execResult: false
  });

  try {
    assert.equal(await copyTextToClipboard("copy me"), false);
  } finally {
    env.restore();
  }
});

test("copyPaletteCss copies through the fallback helper", async () => {
  const env = installClipboardDom({
    writeText: async () => {
      throw new DOMException(POLICY_ERROR, "NotAllowedError");
    },
    execResult: true
  });

  try {
    const css = await copyPaletteCss(
      [{ hex: "#ba4093", primaryUsageRole: "accent", usageRoles: ["accent"] }],
      { pageMeta: { hostname: "example.com" } }
    );
    assert.match(css, /--color-accent: #BA4093;/);
    assert.equal(env.created[0].value, css);
  } finally {
    env.restore();
  }
});

test("clipboard policy errors map to a copy banner instead of extraction copy", () => {
  const error = new Error(POLICY_ERROR);
  assert.equal(isClipboardWriteError(error), true);
  assert.equal(copyFailureMessage(error), ERROR_MESSAGES.COPY_FAILED);
  assert.equal(COPY_BANNER_TITLE, "Couldn't copy");
  assert.doesNotMatch(copyFailureMessage(error), /permissions policy/i);
});
