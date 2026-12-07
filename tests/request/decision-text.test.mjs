import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { REPO_ROOT } from "./lib/paths.mjs";

const rowOf = (id) => readFileSync(join(REPO_ROOT, "docs/decisions/requests.md"), "utf8").split("\n").find((line) => line.startsWith(`- **${id}**`));

test("RL-10: D080 names the exit code the store-unavailable path really returns and the command that prints the fix", () => {
  const row = rowOf("D080");
  assert.ok(row, "D080 is in the ledger");
  assert.ok(row.includes(`exit ${EXIT.storeUnavailable}`), row);
  assert.ok(row.includes("`calmer doctor`"), row);
  assert.doesNotMatch(row, /\brdm\b/);
});
