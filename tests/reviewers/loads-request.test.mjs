import assert from "node:assert/strict";
import { test } from "node:test";
import { runRequestReviews } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/run.mjs";
import { SETTINGS, botEntry, entryOf, snapshotOf, teamEntry } from "./lib/snapshots.mjs";

function world(loads) {
  const reads = [];
  const writes = [];
  const changeHost = {
    snapshot: async (ref, options) => {
      reads.push(options);
      return snapshotOf({ review: options?.loads === undefined || loads === null ? {} : { loads } });
    },
    requestReviews: async (_ref, wanted) => { writes.push(wanted); return {}; },
  };
  return { reads, writes, changeHost };
}

const run = (w, { reviewers = [entryOf("dana"), entryOf("eli"), botEntry("copilot"), teamEntry("core")], settings = { ...SETTINGS, perPersonCap: 5 } } = {}) => runRequestReviews({
  changeHost: w.changeHost, ref: { id: "github.com/o/r#7" }, reviewers, settings, sleep: async () => {},
});

test("the read that plans the requests asks the change host for the load of every human reviewer, and no other read does", async () => {
  const w = world({ dana: 5, eli: 1 });
  const result = await run(w);
  assert.deepEqual(w.reads, [undefined, { loads: ["dana", "eli"] }, undefined]);
  assert.deepEqual(result.lines.filter((line) => line.includes("reviews waiting")), ['reviewer "dana" already has 5 reviews waiting, and the limit is 5']);
});

test("with the cap off or unset no load is asked for", async () => {
  for (const settings of [{ ...SETTINGS, perPersonCap: "off" }, SETTINGS]) {
    const w = world(null);
    await run(w, { settings });
    assert.equal(w.reads.some((options) => options?.loads !== undefined), false);
  }
});

test("a setup with no human reviewer asks for no load", async () => {
  const w = world(null);
  await run(w, { reviewers: [botEntry("copilot"), teamEntry("core")] });
  assert.equal(w.reads.some((options) => options?.loads !== undefined), false);
});
