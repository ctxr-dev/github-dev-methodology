import { test } from "node:test";
import assert from "node:assert/strict";
import { SOLO, mismatches, mismatchesPerAuthority } from "./lib/hardening-kit.mjs";

const quote = (text) => `"${text.replace(/[\\"$`]/g, "\\$&")}"`;
const repeated = (word) => (depth, command) => `${`${word} `.repeat(depth)}${command}`;
const nestedShell = (shell) => (depth, command) => (depth === 0 ? command : `${shell} -c ${quote(nestedShell(shell)(depth - 1, command))}`);

const CHAINS = {
  env: { build: repeated("env"), depths: [9, 12, 40] },
  nice: { build: repeated("nice"), depths: [9, 12] },
  command: { build: repeated("command"), depths: [9, 12] },
  exec: { build: repeated("exec"), depths: [9, 12] },
  nohup: { build: repeated("nohup"), depths: [9, 12] },
  "timeout 5": { build: repeated("timeout 5"), depths: [9, 12] },
  eval: { build: repeated("eval"), depths: [9, 12] },
  "bash -c": { build: nestedShell("bash"), depths: [9, 11] },
  "zsh -c": { build: nestedShell("zsh"), depths: [9, 11] },
};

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
