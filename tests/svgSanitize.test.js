import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { safeDecodeFragmentId, sanitizeSvgMarkup } from "../src/core/svgSanitize.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

test("safeDecodeFragmentId returns decoded ids and null for malformed escapes", () => {
  assert.equal(safeDecodeFragmentId("icon-home"), "icon-home");
  assert.equal(safeDecodeFragmentId("icon%2Dhome"), "icon-home");
  assert.equal(safeDecodeFragmentId("%"), null);
  assert.equal(safeDecodeFragmentId("%E0%A4%A"), null);
});

test("sanitizeSvgMarkup strips scripts, handlers, and javascript URLs", () => {
  const dirty = `
    <svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
      <script>alert(1)</script>
      <foreignObject><div>x</div></foreignObject>
      <a href="javascript:alert(1)"><path d="M0 0h10v10z"/></a>
      <image href="javascript:alert(1)" />
      <path d="M1 1h8v8z" onclick="alert(1)" fill="#111"/>
    </svg>
  `;
  const clean = sanitizeSvgMarkup(dirty);
  assert.match(clean, /<svg\b/i);
  assert.match(clean, /<path\b/i);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /foreignObject/i);
  assert.doesNotMatch(clean, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(clean, /javascript:/i);
});

test("sanitizeSvgMarkup keeps ordinary icon shapes", () => {
  const clean = sanitizeSvgMarkup(
    '<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" fill="#111827"/></svg>'
  );
  assert.match(clean, /viewBox="0 0 24 24"/);
  assert.match(clean, /fill="#111827"/);
});

test("extractAssets.js uses safe decode and does not fall back to raw symbol HTML", () => {
  const src = readFileSync(join(root, "src/content/extractAssets.js"), "utf8");
  assert.match(src, /function safeDecodeFragmentId/);
  assert.match(src, /function sanitizeSvgMarkup/);
  assert.doesNotMatch(src, /symbol\.innerHTML/);
  assert.doesNotMatch(src, /decodeURIComponent\(href\.slice/);
});

test("togglePanel.js only closes an owned panel host", () => {
  const src = readFileSync(join(root, "src/content/togglePanel.js"), "utf8");
  assert.match(src, /data-prism-panel-host/);
  assert.match(src, /querySelector\(`\[\$\{HOST_ATTR\}\]`\)/);
  assert.doesNotMatch(src, /getElementById\(HOST_ID\)[\s\S]{0,80}existing\.remove\(\)/);
});
