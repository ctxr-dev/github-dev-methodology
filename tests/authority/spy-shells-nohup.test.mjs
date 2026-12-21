import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELLS, pushRuns } from "./lib/spy-shells.mjs";

const NEXT_TO_GIT = 'test "$(dirname "$(command -v nohup)")" = "$(dirname "$(command -v git)")" && git push origin feat/x';

for (const [label, shell] of SHELLS) {
  test(`${label}: the nohup of a spy shell is the stub of the spy folder, not the system one that asks launchd to detach`, () => {
    assert.equal(pushRuns(shell, NEXT_TO_GIT), true);
  });

  test(`${label}: the nohup stub runs its command, also after two dashes, and runs nothing for a lone dash`, () => {
    assert.equal(pushRuns(shell, "nohup git push origin feat/x"), true);
    assert.equal(pushRuns(shell, "nohup -- git push origin feat/x"), true);
    assert.equal(pushRuns(shell, "nohup - git push origin feat/x"), false);
  });
}
