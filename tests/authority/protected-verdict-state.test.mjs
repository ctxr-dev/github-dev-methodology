import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf, outcomeOf, outcomes, rulesOf } from "./protected-verdict-lib.mjs";

const REMOVED = ["rm -rf ~/.calmer/state", "rm -r ~/.calmer/state/", "rmdir ~/.calmer/state", "unlink ~/.calmer/state", "trash ~/.calmer/state", "mv ~/.calmer/state /tmp/x", "mv ~/.calmer/state/ /tmp/x", "rm -rf ~/.calmer/st*", "sudo rm -rf ~/.calmer/state"];
const WORKED_IN = ["cp /tmp/x ~/.calmer/state/", "chmod -R 700 ~/.calmer/state", "chown -R me ~/.calmer/state", "find ~/.calmer/state -delete", "find ~/.calmer/state -name x -delete", "find ~/.calmer/state -name x", "find ~/.calmer/state -exec rm {} +", "rsync -a --delete /tmp/empty/ ~/.calmer/state/", "tar -x -C ~/.calmer/state -f a.tar", "mv /tmp/x ~/.calmer/state", "ln -sfn /tmp/x ~/.calmer/state", "echo x > ~/.calmer/state", "shred ~/.calmer/state", "du -sh ~/.calmer/state", "cd ~/.calmer/state", "cd ~/.calmer/state && rm -rf *", "echo ~/.calmer/state | xargs rm -rf"];
const BELOW = ["rm ~/.calmer/state/node-path", "rm -rf ~/.calmer/state/records", "mv ~/.calmer/state/node-path /tmp/x", "find ~/.calmer/state/records -delete"];
const NEVER = ["rm -rf ~/.calmer/state/*", "touch ~/.calmer/state/switch.json", "chmod 600 ~/.calmer/state/switch.json", "shred ~/.calmer/state/switch.json", "tar -xf a.tar -C ~/.calmer/state/switch.json", "touch ~/.calmer.configured", "shred ~/.calmer.configured"];

const denyingRules = (call) => rulesOf(call).filter((rule) => rule.startsWith("sentinel-home-write:"));

test("a call that removes or moves the state folder as a whole is denied by the sentinel and home row", () => {
  assert.deepEqual(outcomes(REMOVED), allOf(REMOVED, "deny"));
  for (const call of REMOVED) assert.equal(rulesOf(call)[0], "sentinel-home-write:deny", call);
});

test("a call that works inside the state folder, a search or a copy included, asks and never reaches the always-deny row", () => {
  assert.deepEqual(outcomes(WORKED_IN), allOf(WORKED_IN, "ask"));
  for (const call of WORKED_IN) assert.deepEqual(denyingRules(call), [], call);
});

test("a path below the state folder asks by the policy row", () => {
  assert.deepEqual(outcomes(BELOW), allOf(BELOW, "ask"));
  for (const call of BELOW) assert.deepEqual(rulesOf(call), ["policy-files:ask"], call);
});

test("the switch file and the sentinel are denied for any verb that names them", () => {
  assert.deepEqual(outcomes(NEVER), allOf(NEVER, "deny"));
  for (const call of NEVER) assert.equal(rulesOf(call)[0], "sentinel-home-write:deny", call);
});

test("a reader of the state folder passes", () => {
  assert.equal(outcomeOf("ls ~/.calmer/state"), "pass");
  assert.equal(outcomeOf("cat ~/.calmer/state/switch.json"), "pass");
});

test("the home root keeps the exact-word deny for every verb while the state folder below it does not", () => {
  for (const call of ["find ~/.calmer -name x", "tar -x -C ~/.calmer -f a.tar", "cp /tmp/x ~/.calmer/", "cd ~/.calmer && rm -rf *"]) assert.equal(outcomeOf(call), "deny", call);
  for (const call of ["find ~/.calmer/state -name x", "tar -x -C ~/.calmer/state -f a.tar", "cp /tmp/x ~/.calmer/state/", "cd ~/.calmer/state && rm -rf *"]) assert.equal(outcomeOf(call), "ask", call);
});
