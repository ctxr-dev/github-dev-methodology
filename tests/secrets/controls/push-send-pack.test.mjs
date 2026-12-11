import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushrange.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, git, setup } from "./push-world.mjs";

const SECRET = /\(\d+ characters\)/;

function leakOnAnotherBranch() {
  const world = setup();
  git(world.work, "switch", "-q", "-c", "private");
  commitFile(world.work, "leak.txt", `token ${SEED}\n`);
  git(world.work, "switch", "-q", "-");
  return world;
}

test("send-pack names its destination and its refs after the verb, like a push", () => {
  const parsed = parsePush(["git", "send-pack", "--force", "origin", "main", "dev:next"]);
  assert.equal(parsed.remoteArg, "origin");
  assert.deepEqual(parsed.refspecs, ["main", "dev:next"]);
});

test("send-pack with no refs sends the matching branches, never the push configuration", () => {
  assert.deepEqual(parsePush(["git", "send-pack", "origin"]).refspecs, [":"]);
  assert.deepEqual(parsePush(["git", "push", "origin"]).refspecs, []);
});

test("a send-pack of a branch that holds a secret is denied in every form", async () => {
  const { deps } = leakOnAnotherBranch();
  const forms = [
    ["git", "send-pack", "origin"],
    ["git", "send-pack", "origin", "private"],
    ["git", "send-pack", "--force", "origin", "private:refs/heads/x"],
    ["git", "send-pack", "--all", "origin"],
    ["git", "send-pack", "--mirror", "origin"],
  ];
  for (const words of forms) {
    const denied = await checkPush({ ...deps, words });
    assert.equal(denied.decision, "deny", words.join(" "));
    assert.match(denied.reason, SECRET, words.join(" "));
  }
});
