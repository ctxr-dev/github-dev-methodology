import { test } from "node:test";
import assert from "node:assert/strict";
import { SOLO, mismatches, mismatchesPerAuthority } from "./lib/hardening-kit.mjs";
import { CHAINS } from "./lib/depth-chains.mjs";

const HELD = ["'gh' pr merge 12", "g\\h pr merge 12", "$'\\x67h' pr merge 12", "git branch -D feat/x", "'git' branch -D feat/x", "$'\\x67it' push origin feat/x"];
const FREE = ["ls", "echo hello", "FOO=1 ls"];

const calls = (name, commands) => CHAINS[name].depths.flatMap((depth) => commands.map((command) => CHAINS[name].build(depth, command)));

for (const name of Object.keys(CHAINS)) {
  test(`a ${name} chain past the depth limit is held when it holds a git or gh word, however the word is spelled`, async () => {
    assert.deepEqual(await mismatchesPerAuthority(calls(name, HELD), "ask", SOLO), []);
  });

  test(`a ${name} chain past the depth limit that holds no command Calmer locks still runs`, async () => {
    assert.deepEqual(await mismatches(calls(name, FREE), "pass", SOLO), []);
  });
}

test("the same words one level inside the limit are still judged by the lock that covers them", async () => {
  assert.deepEqual(await mismatchesPerAuthority([CHAINS.env.build(8, "git push --force origin feat/x")], "deny", SOLO), []);
});
