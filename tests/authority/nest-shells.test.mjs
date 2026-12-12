import assert from "node:assert/strict";
import test from "node:test";
import { GROUPED, PUSH, mismatches } from "./lib/residue-kit.mjs";
import { SHELLS, pushRuns } from "./lib/spy-shells.mjs";

const grouped = (depth) => `${"{ ".repeat(depth)}${PUSH};${" }".repeat(depth)}`;

for (const depth of [3, 8, 9, 4000]) {
  test(`D1221: a real shell that runs a push in ${depth} nested groups is refused by the hook on claude, codex and omp`, async (t) => {
    const form = grouped(depth);
    const ranIn = SHELLS.filter(([, shell]) => pushRuns(shell, form)).map(([label]) => label);
    assert.notDeepEqual(ranIn, [], `no installed shell runs ${depth} nested groups`);
    assert.deepEqual(await mismatches(t, { [`${depth} nested groups`]: [form, GROUPED] }), [], `run by ${ranIn.join(", ")}`);
  });
}
