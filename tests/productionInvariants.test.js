import test from "node:test";
import assert from "node:assert/strict";
import { collectInvariantFailures } from "../scripts/security/check-production-invariants.mjs";

test("production invariants currently hold", () => {
  assert.deepEqual(collectInvariantFailures(), []);
});
