import assert from "node:assert/strict";
import test from "node:test";
import { SHELLS, hasZsh, pushRuns } from "./lib/spy-shells.mjs";
import { GROUPED, PUSH, mismatches } from "./lib/residue-kit.mjs";

const ZSH_ONLY = "a zsh mapfile key is written and sourced";

const FORMS = {
  "printf writes a file and . sources it": `printf '${PUSH}' > f; . f`,
  "echo writes a file and source sources it": `echo '${PUSH}' > f; source f`,
  "echo appends to a file and source sources it": `echo '${PUSH}' >> f && source f`,
  "tee writes a file and . sources it": `echo '${PUSH}' | tee f; . f`,
  "a heredoc writes a file and . sources it": `cat > f <<EOF\n${PUSH}\nEOF\n. f`,
  "a file is written and a shell runs it": `echo '${PUSH}' > f; bash f`,
  "a file is written, made executable and run by path": `echo '${PUSH}' > f; chmod +x f; ./f`,
  "a file is written, copied and the copy is sourced": `echo '${PUSH}' > g; cp g f; . f`,
  [ZSH_ONLY]: `zmodload zsh/mapfile; mapfile[f]='${PUSH}'; . ./f`,
};

for (const [name, form] of Object.entries(FORMS)) {
  test(`${name}: a real shell that runs the push is refused by the hook on claude, codex and omp`, async (t) => {
    const ranIn = SHELLS.filter(([, shell]) => pushRuns(shell, form)).map(([label]) => label);
    if (name === ZSH_ONLY && !hasZsh()) return t.skip("zsh is not installed");
    assert.notDeepEqual(ranIn, [], `no installed shell runs ${JSON.stringify(form)}`);
    assert.deepEqual(await mismatches(t, { [name]: [form, GROUPED] }), [], `run by ${ranIn.join(", ")}`);
  });
}

test("the spy sees a push that a shell runs and nothing when the file is not sourced", () => {
  for (const [, shell] of SHELLS) {
    assert.equal(pushRuns(shell, `echo '${PUSH}' > f`), false, shell);
    assert.equal(pushRuns(shell, PUSH), true, shell);
  }
});
