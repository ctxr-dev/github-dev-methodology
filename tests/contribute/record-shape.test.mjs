import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { listRecords, readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { OWN_REPO, SECRET_REPO, UPSTREAM, gitRepo, upstreamWorld } from "../launcher/lib/upstream-world.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const UNREADABLE = "calmer: a file of a contribution in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor";
const VALID = { v: 2, id: "FIX-1", key: "FIX-1", login: "alice", branch: "fix/fix-1", state: "opened", mode: "pull", pull: 7, issue: null, fork: null };
const DAMAGED = Object.freeze([
  ["JSON null", "null"],
  ["a JSON list", "[]"],
  ["a JSON number", "7"],
  ["a JSON string", '"FIX-1"'],
  ["an object with no id", JSON.stringify({ ...VALID, id: undefined })],
  ["an object with a number for its id", JSON.stringify({ ...VALID, id: 1 })],
  ["an object with a null id", JSON.stringify({ ...VALID, id: null })],
  ["an object with no pull and no id", JSON.stringify({ v: 2, state: "opened" })],
]);

function writeRecord(home, text) {
  mkdirSync(join(home, "contrib", "FIX-1"), { recursive: true });
  writeFileSync(join(home, "contrib", "FIX-1", "record.json"), text);
}

for (const [name, text] of DAMAGED) {
  test(`R6-OU-5: a record file that holds ${name} is refused and never read as absent`, (t) => {
    const home = join(tmpDir(t, "ct-record-shape-"), "home");
    writeRecord(home, text);
    assert.throws(() => readRecord({ home, id: "FIX-1" }), { message: UNREADABLE });
    assert.throws(() => listRecords({ home }), { message: UNREADABLE });
  });
}

test("R6-OU-5: a contribution folder with no record file is still absent, and a valid record is still read", (t) => {
  const home = join(tmpDir(t, "ct-record-shape-"), "home");
  mkdirSync(join(home, "contrib", "FIX-1"), { recursive: true });
  assert.equal(readRecord({ home, id: "FIX-1" }), null);
  assert.deepEqual(listRecords({ home }), []);
  writeRecord(home, JSON.stringify(VALID));
  assert.deepEqual(listRecords({ home }).map((record) => record.id), ["FIX-1"]);
});

test("R6-OU-5: the hook stops a private name sent to the upstream when the only record is damaged, as it does for a record that is not JSON", async (t) => {
  const command = `gh issue comment 7 -R ${UPSTREAM} -b "see ${SECRET_REPO}"`;
  const verdictFor = async (text) => {
    const world = await upstreamWorld(t, { records: [] });
    writeRecord(world.home, text);
    const own = gitRepo(t, { origin: `https://github.com/${OWN_REPO}.git`, label: "own" });
    const payload = { session_id: "sess-1", tool_name: "Bash", tool_input: { command }, cwd: own };
    return runHook({ client: "claude", event: "PreToolUse", payload, env: {}, ports: world.ports({ cwd: own }) });
  };
  const control = await verdictFor("{not json");
  assert.equal(control.d, "deny");
  for (const [name, text] of DAMAGED) {
    const verdict = await verdictFor(text);
    assert.deepEqual({ d: verdict.d, r: verdict.r }, { d: control.d, r: control.r }, name);
  }
});
