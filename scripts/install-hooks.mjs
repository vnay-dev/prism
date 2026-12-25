#!/usr/bin/env node
// Installs the project git hooks into .git/hooks.
// Run once per clone:  node scripts/install-hooks.mjs
// (also via npm prepare)
//
// .git/hooks is not version-controlled, so this copies thin shims that
// delegate to the tracked logic in scripts/git-hooks/.

import { writeFileSync, chmodSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const HOOKS = ["pre-commit", "pre-push"];

function gitHooksDir() {
  return execFileSync("git", ["rev-parse", "--git-path", "hooks"], {
    encoding: "utf8",
  }).trim();
}

function shimFor(name) {
  return `#!/bin/sh
# Installed shim -> delegates to the version-controlled hook logic.
# Source: scripts/git-hooks/${name}.mjs   (regenerate via scripts/install-hooks.mjs)
exec node scripts/git-hooks/${name}.mjs "$@"
`;
}

const hooksDir = gitHooksDir();
if (!existsSync(hooksDir)) mkdirSync(hooksDir, { recursive: true });

for (const name of HOOKS) {
  const target = join(hooksDir, name);
  writeFileSync(target, shimFor(name));
  chmodSync(target, 0o755);
  process.stdout.write(`installed ${name} hook -> ${target}\n`);
}
