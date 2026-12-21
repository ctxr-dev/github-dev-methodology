import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listRecords, readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const UNREADABLE = "calmer: a file of a contribution in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor";
const RECORD = Object.freeze({ v: 2, id: "FIX-1", key: "FIX-1", login: "alice", branch: "fix/fix-1", state: "opened", mode: "pull", pull: 7, issue: null, fork: null });

function homeWith(t, record) {
  const home = join(tmpDir(t, "ct-pull-shape-"), "home");
  mkdirSync(join(home, "contrib", record.id), { recursive: true });
  writeFileSync(join(home, "contrib", record.id, "record.json"), JSON.stringify(record));
  return home;
}

for (const [name, pull] of [["a string", "7"], ["a fraction", 7.5], ["zero", 0], ["a negative number", -3], ["true", true], ["a list", [7]], ["an object", { number: 7 }]]) {
  test(`R5-OU-26: a record whose pull is ${name} counts as unreadable and is not skipped`, (t) => {
    const home = homeWith(t, { ...RECORD, pull });
    assert.throws(() => readRecord({ home, id: "FIX-1" }), { message: UNREADABLE });
    assert.throws(() => listRecords({ home }), { message: UNREADABLE });
  });
}

test("R5-OU-26: a record with no pull key counts as unreadable", (t) => {
  const { pull, ...without } = RECORD;
  const home = homeWith(t, without);
  assert.equal(pull, 7);
  assert.throws(() => readRecord({ home, id: "FIX-1" }), { message: UNREADABLE });
});

for (const pull of [null, 7]) {
  test(`R5-OU-26: a record whose pull is ${pull === null ? "null" : "a whole number"} is read`, (t) => {
    const home = homeWith(t, { ...RECORD, pull });
    assert.equal(readRecord({ home, id: "FIX-1" }).pull, pull);
    assert.deepEqual(listRecords({ home }).map((record) => record.id), ["FIX-1"]);
  });
}
