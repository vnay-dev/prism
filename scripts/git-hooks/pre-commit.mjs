#!/usr/bin/env node
// Pre-commit safety net: require a real GA4 Measurement ID in the index.
//
// Local testing often clears GA4_MEASUREMENT_ID to "" so unpacked builds do
// not pollute production analytics. That empty value must not be committed.
// Clear it in the working tree while developing; restore before `git commit`.
//
// Escape hatch:
//   SKIP_GA4_CHECK=1 git commit ...

import { execFileSync } from "node:child_process";

const CONFIG_PATH = "src/core/analyticsConfig.js";
const ID_EXPORT = /export\s+const\s+GA4_MEASUREMENT_ID\s*=\s*["']([^"']*)["']/;
const VALID_ID = /^G-[A-Z0-9]+$/i;

function fail(message) {
  process.stderr.write(`\n\x1b[31m✗ commit blocked\x1b[0m  ${message}\n\n`);
  process.exit(1);
}

function indexFile(path) {
  try {
    return execFileSync("git", ["show", `:${path}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

function main() {
  if (process.env.SKIP_GA4_CHECK) process.exit(0);

  const source = indexFile(CONFIG_PATH);
  if (source == null) {
    fail(
      `${CONFIG_PATH} is missing from the git index.\n` +
        `  Analytics config must stay in the repo with a valid Measurement ID.`
    );
  }

  const match = source.match(ID_EXPORT);
  const value = match ? match[1].trim() : "";

  if (!VALID_ID.test(value)) {
    fail(
      `GA4_MEASUREMENT_ID is empty or invalid in ${CONFIG_PATH}.\n` +
        `  Local testing? Keep "" only in your working tree — restore a real\n` +
        `  G-… id before committing so production analytics stay enabled.\n` +
        `  Intentional skip? Use: SKIP_GA4_CHECK=1 git commit ...`
    );
  }

  process.exit(0);
}

main();
