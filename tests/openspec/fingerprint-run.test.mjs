import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../tools/openspec/guards/fingerprint.mjs";
import {
  deltaText, mainSpecPath, put, specText, tempRoot,
} from "./chain-fixtures.mjs";

const MAIN = specText("process/alpha", { Alpha: "The system SHALL alpha." });
const MODIFY_ALPHA = deltaText({ MODIFIED: { Alpha: "The system SHALL alpha twice." } });
const ADD_GAMMA = deltaText({ ADDED: { Gamma: "The system SHALL gamma." } });
const USAGE = "usage: node tests/tools/openspec/cli.mjs base <change>";

function sandbox(change, delta) {
  const root = tempRoot("fingerprint-run");
  put(root, mainSpecPath("process/alpha"), MAIN);
  put(root, `openspec/changes/${change}/specs/process/alpha/spec.md`, delta);
  return root;
}

async function runCommand(args, root) {
  const lines = { out: [], err: [] };
  const code = await run(args, { root, stdout: (line) => lines.out.push(line), stderr: (line) => lines.err.push(line) });
  return { code, ...lines };
}

test("base records the fingerprints of a change and says where it wrote them", async () => {
  const root = sandbox("amend", MODIFY_ALPHA);
  const result = await runCommand(["amend"], root);
  assert.deepEqual(result, { code: 0, out: ["wrote openspec/changes/amend/base.json"], err: [] });
  assert.ok(existsSync(join(root, "openspec", "changes", "amend", "base.json")));
});

test("base on a change with no target writes nothing and says so", async () => {
  const root = sandbox("adds", ADD_GAMMA);
  const result = await runCommand(["adds"], root);
  assert.deepEqual(result, { code: 0, out: ["no MODIFIED, REMOVED or RENAMED target in adds, base.json not written"], err: [] });
  assert.ok(!existsSync(join(root, "openspec", "changes", "adds", "base.json")));
});

test("base on a change that does not exist exits 1 and names it", async () => {
  const result = await runCommand(["nope"], sandbox("amend", MODIFY_ALPHA));
  assert.deepEqual(result, { code: 1, out: [], err: ["openspec/changes/nope does not exist"] });
});

test("base with no argument, two arguments or a flag is a usage error", async () => {
  const root = sandbox("amend", MODIFY_ALPHA);
  for (const args of [[], ["a", "b"], ["--force"]]) {
    assert.deepEqual(await runCommand(args, root), { code: 64, out: [], err: [USAGE] }, args.join(" "));
  }
  assert.ok(!existsSync(join(root, "openspec", "changes", "amend", "base.json")));
});
