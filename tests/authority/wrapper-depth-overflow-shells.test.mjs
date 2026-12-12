import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAINS } from "./lib/depth-chains.mjs";
import { SHELLS, pushRuns } from "./lib/spy-shells.mjs";

const NOT_RUNNABLE_HERE = ["exec", "timeout 5"];
const RUNNABLE = Object.entries(CHAINS).filter(([name]) => !NOT_RUNNABLE_HERE.includes(name));
const HELD = ["git push origin feat/x", "'git' push origin feat/x", "g\\it push origin feat/x", "$'\\x67it' push origin feat/x"];
const FREE = ["ls", "echo hello"];

for (const [label, shell] of SHELLS) {
  test(`${label}: every spelling that the hold covers runs the push when the chain is past the depth limit`, () => {
    for (const [name, { build }] of RUNNABLE) {
      for (const command of HELD) assert.equal(pushRuns(shell, build(9, command)), true, `${name}: ${command}`);
    }
  });

  test(`${label}: the calls that the hold lets through run no push past the depth limit`, () => {
    for (const [name, { build }] of RUNNABLE) {
      for (const command of FREE) assert.equal(pushRuns(shell, build(9, command)), false, `${name}: ${command}`);
    }
  });
}
