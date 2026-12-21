import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { listRecords, readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { FilesystemRefused } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/core-seams.mjs";
import { createOutput, printThrown } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { contributionWorld } from "../outcomes/lib/contribution-world.mjs";
import { PULL } from "../outcomes/lib/round-world.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";

const REFUSAL = "calmer: a file of a contribution in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor";
const DAMAGED = Object.freeze({
  "a record that is not JSON": (folder) => writeFileSync(join(folder, "record.json"), "{ not json"),
  "a record that is a folder": (folder) => mkdirSync(join(folder, "record.json")),
  "a record whose pull is a string": (folder) => writeFileSync(join(folder, "record.json"), JSON.stringify({ v: 2, id: "FIX-2", pull: "7" })),
});

function caught(read) {
  try {
    read();
  } catch (error) {
    return error;
  }
  return null;
}

async function printed(error) {
  const written = { out: [], err: [] };
  const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker: seededMasker() });
  return { exit: await printThrown(error, output), err: written.err.join(""), out: written.out.join("") };
}

function damage(folder, how) {
  mkdirSync(folder, { recursive: true });
  how(folder);
}

for (const [name, how] of Object.entries(DAMAGED)) {
  test(`R5-OU-24: ${name} is refused with the typed refusal that the command line prints as one line`, async (t) => {
    const home = join(tmpDir(t, "ct-refusal-"), "home");
    damage(join(home, "contrib", "FIX-2"), how);
    for (const read of [() => listRecords({ home }), () => readRecord({ home, id: "FIX-2" })]) {
      const error = caught(read);
      assert.ok(error instanceof FilesystemRefused, String(error));
      assert.deepEqual(await printed(error), { exit: 1, err: `${REFUSAL}\n`, out: "" });
    }
  });

  test(`R5-OU-24: ${name} stops a review round with that refusal before anything is stored or sent`, async (t) => {
    const world = contributionWorld(t);
    damage(join(world.home, "contrib", "FIX-2"), how);
    await assert.rejects(run([String(PULL)], world.ctx), (error) => error instanceof FilesystemRefused && error.message === REFUSAL);
    assert.deepEqual(world.sends(), []);
  });
}
