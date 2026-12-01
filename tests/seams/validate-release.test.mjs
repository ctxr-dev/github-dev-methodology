import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { REPO_ROOT, SCRIPTS_DIR, tmpDir } from "./lib/tmp.mjs";

async function run(argv) {
  const lines = [];
  const output = createOutput({ out: (text) => lines.push(text), err: (text) => lines.push(text), masker: { mask: (text) => text } });
  const exit = await main(argv, { output, loadMasker: async () => null });
  return { exit, lines };
}

test("validate release passes on this repository, prints every check and the success line only on exit 0", async () => {
  const { exit, lines } = await run(["validate", "release", "--root", REPO_ROOT]);
  assert.equal(exit, 0, lines.join(""));
  assert.match(lines.join(""), /ok core-seams contract fixtures validate/);
  assert.match(lines.join(""), /validate release: \d+ checks ok/);
});

test("validate release refuses a folder that is not this repository", async (t) => {
  const { exit, lines } = await run(["validate", "release", "--root", tmpDir(t), "--json"]);
  assert.equal(exit, 2);
  assert.equal(JSON.parse(lines[0]).ok, false);
});

test("the real entry point runs validate release to the end, because a check that imports calmer.mjs must not wait for the entry module", () => {
  const entry = join(SCRIPTS_DIR, "calmer.mjs");
  const result = spawnSync(process.execPath, [entry, "validate", "release", "--root", REPO_ROOT], { encoding: "utf8", timeout: 120_000 });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /validate release: \d+ checks ok/);
});
