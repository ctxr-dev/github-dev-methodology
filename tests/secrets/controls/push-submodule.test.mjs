import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPush, scanById } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { commitFile, git, scanArgs, setup, texts } from "./push-world.mjs";

const GITLINK_ID = "1".repeat(40);

function gitlinkCommit(work) {
  git(work, "update-index", "--add", "--cacheinfo", `160000,${GITLINK_ID},vendor/lib`);
  git(work, "commit", "-q", "-m", "bump submodule");
}

const push = (world, ...flags) => checkPush({ ...world.deps, words: ["git", "push", ...flags, "origin", "main"] });
const modeConfig = (work, key, value) => git(work, "config", key, value);

test("C112 and C167: on-demand and only are denied with the submodule sentence when the range changes a gitlink, check and no pass", async () => {
  const world = setup();
  gitlinkCommit(world.work);
  for (const mode of ["on-demand", "only"]) {
    const denied = await push(world, `--recurse-submodules=${mode}`);
    assert.equal(denied.decision, "deny", mode);
    assert.equal(denied.reason, texts.pushSubmodule, mode);
  }
  for (const flags of [["--recurse-submodules=check"], ["--recurse-submodules=no"], ["--no-recurse-submodules"], []]) {
    assert.equal((await push(world, ...flags)).decision, "allow", flags.join(" "));
  }
});

test("C167: push.recurseSubmodules=on-demand and submodule.recurse=true deny a plain push, and the flag beats the setting", async () => {
  const world = setup();
  gitlinkCommit(world.work);
  modeConfig(world.work, "push.recurseSubmodules", "on-demand");
  assert.equal((await push(world)).reason, texts.pushSubmodule);
  assert.equal((await push(world, "--recurse-submodules=check")).decision, "allow");
  assert.equal((await push(world, "--no-recurse-submodules")).decision, "allow");
  modeConfig(world.work, "push.recurseSubmodules", "check");
  assert.equal((await push(world)).decision, "allow");
  git(world.work, "config", "--unset", "push.recurseSubmodules");
  modeConfig(world.work, "submodule.recurse", "true");
  assert.equal((await push(world)).reason, texts.pushSubmodule);
  assert.equal((await push(world, "--recurse-submodules=no")).decision, "allow");
});

test("C167: a range with no gitlink passes in every mode", async () => {
  const world = setup();
  commitFile(world.work, "plain.txt", "plain\n");
  for (const flags of [["--recurse-submodules=on-demand"], ["--recurse-submodules=only"], ["--recurse-submodules=check"], []]) {
    assert.equal((await push(world, ...flags)).decision, "allow", flags.join(" "));
  }
  modeConfig(world.work, "submodule.recurse", "true");
  assert.equal((await push(world)).decision, "allow");
});

test("C117: the scan by id refuses a record of another epoch with a sentence that names calmer doctor and never clears it", async () => {
  const world = setup();
  const bigLine = `${"x".repeat(98)}\n`;
  commitFile(world.work, "big.txt", bigLine.repeat(110000));
  const denied = await checkPush(world.deps);
  assert.match(denied.id ?? "", /^[0-9a-f]{16}$/);
  const result = await scanById(scanArgs(world, denied.id, { engines: ["another-engine"] }));
  assert.deepEqual([result.exit, result.lines], [1, [texts.scanOtherEpoch]]);
  assert.ok(texts.scanOtherEpoch.includes("calmer doctor"));
  const again = await checkPush(world.deps);
  assert.equal(again.id, denied.id);
  assert.equal(again.decision, "deny");
});
