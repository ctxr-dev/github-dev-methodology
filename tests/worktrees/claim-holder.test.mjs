import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { leaseChainDir } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { IDENTITY, layerOf } from "../seams/lib/compose-world.mjs";
import { claimWorld } from "./lib/claim-world.mjs";
import { makeEnv } from "./lib/env.mjs";

const said = (result) => result.out + result.err;
const held = (w, number) => existsSync(leaseChainDir(w.home, IDENTITY, String(number)));
const modeOf = (mode) => ({ layer: layerOf({ profile: "solo", "claim.mode": mode }) });

test("warn mode claims an issue that another login holds and prints one warning", async (t) => {
  const w = claimWorld(t);
  w.assign(1, "amy");
  const result = await w.inProcess(["work", "1"]);
  assert.equal(result.exit, 0, said(result));
  assert.match(said(result), /warning: #1 is already assigned to amy; two agents could still clash/);
  assert.deepEqual(w.assignees(1), ["amy", "meshin-dev"]);
  assert.equal(held(w, 1), true);
});

test("an unassigned issue and an issue that only the login holds give no warning", async (t) => {
  const w = claimWorld(t);
  w.assign(2, "meshin-dev");
  for (const number of [1, 2]) {
    const result = await w.inProcess(["work", String(number)]);
    assert.equal(result.exit, 0, said(result));
    assert.doesNotMatch(said(result), /warning/);
  }
});

test("stop mode stops on another holder with exit 4 and changes nothing", async (t) => {
  const w = claimWorld(t, modeOf("stop"));
  w.assign(1, "amy");
  const result = await w.inProcess(["work", "1"]);
  assert.equal(result.exit, 4, said(result));
  assert.match(said(result), /#1 is already assigned to amy/);
  assert.match(said(result), /calmer work 1 --confirm/);
  assert.deepEqual(w.assignees(1), ["amy"]);
  assert.equal(w.assignWrites().length, 0);
  assert.equal(held(w, 1), false);
  assert.equal(existsSync(join(w.home, "worktrees/github.com/acme/widgets/1")), false);
});

test("stop mode with --confirm takes the issue after the owner said yes, still warning about the holder", async (t) => {
  const w = claimWorld(t, modeOf("stop"));
  w.assign(1, "amy");
  const result = await w.inProcess(["work", "1", "--confirm"]);
  assert.equal(result.exit, 0, said(result));
  assert.match(said(result), /warning: #1 is already assigned to amy/);
  assert.deepEqual(w.assignees(1), ["amy", "meshin-dev"]);
  assert.equal(held(w, 1), true);
});

test("stop mode on a free issue claims it as usual", async (t) => {
  const w = claimWorld(t, modeOf("stop"));
  const result = await w.inProcess(["work", "1"]);
  assert.equal(result.exit, 0, said(result));
  assert.deepEqual(w.assignees(1), ["meshin-dev"]);
});

test("none mode does not even read the holders", async (t) => {
  const w = claimWorld(t, modeOf("none"));
  w.assign(1, "amy");
  const result = await w.inProcess(["work", "1"]);
  assert.equal(result.exit, 0, said(result));
  assert.deepEqual(w.assignees(1), ["amy"]);
  assert.doesNotMatch(said(result), /warning/);
});

test("stop is asked of the capability only without --confirm, and a held refusal writes no lease", async (t) => {
  const env = makeEnv(t);
  const asked = [];
  const claims = { claim: async (number, options) => { asked.push(options); return { ok: false, refused: "held", holders: ["amy"], lines: ["claim refused: #7 is already assigned to amy"] }; } };
  const stop = (extra) => env.kit(undefined, { claims, config: (key) => (key === "claim.mode" ? "stop" : key === "worktrees.copy_list" ? [] : undefined), ...extra });
  const refused = await work(stop(), { key: "7" });
  assert.equal(refused.exit, 4);
  assert.match(refused.lines.join("\n"), /already assigned to amy/);
  assert.equal(existsSync(env.kit().chains.dirOf(env.kit().repository.identity, "7")), false);
  await work(stop(), { key: "7", confirm: true });
  assert.deepEqual(asked, [{ stopIfHeld: true }, { stopIfHeld: false }]);
});
