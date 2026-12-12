import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELLS, hasZsh, pushRuns } from "./lib/spy-shells.mjs";
import { PLAIN_WORDS, ZSH_RUNS } from "./lib/zsh-modifier-forms.mjs";

const ZSH = SHELLS.filter(([label]) => label === "zsh 5.9");

test("every form of the zsh table runs the spy push in a real zsh", async (t) => {
  if (!hasZsh()) return t.skip("zsh is not installed");
  const idle = Object.keys(ZSH_RUNS).filter((form) => !ZSH.some(([, shell]) => pushRuns(shell, form)));
  assert.deepEqual(idle, [], "forms that the spy zsh did not run");
});

test("the plain words of the table run no push in any installed shell", () => {
  for (const [, [form]] of Object.entries(PLAIN_WORDS)) {
    for (const [label, shell] of SHELLS) assert.equal(pushRuns(shell, form), false, `${label}: ${form}`);
  }
});

test("a lone dash and an equals word run nothing in bash 3.2 and bash 5.3", () => {
  for (const [label, shell] of SHELLS.filter(([name]) => name.startsWith("bash"))) {
    for (const form of ["exec - git push origin feat/x", "env =git push origin feat/x", "=git push origin feat/x"]) {
      assert.equal(pushRuns(shell, form), false, `${label}: ${form}`);
    }
  }
});
