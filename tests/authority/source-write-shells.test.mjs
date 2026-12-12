import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { GROUPED, PUSH, mismatches } from "./lib/residue-kit.mjs";

const SHELLS = [
  ["bash 3.2", "/bin/bash"],
  ["bash 5.3", "/opt/homebrew/bin/bash"],
  ["zsh 5.9", "/bin/zsh"],
].filter(([, path]) => existsSync(path));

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

function pushRuns(shell, form) {
  const root = mkdtempSync(join(tmpdir(), "source-write-"));
  const bin = join(root, "bin");
  const work = join(root, "work");
  const log = join(root, "log");
  mkdirSync(bin);
  mkdirSync(work);
  writeFileSync(join(bin, "git"), `#!/bin/sh\necho "git $*" >> "${log}"\n`);
  chmodSync(join(bin, "git"), 0o755);
  try {
    execFileSync(shell, ["-c", form], { cwd: work, env: { PATH: `${bin}:/usr/bin:/bin`, HOME: work }, stdio: "ignore", timeout: 10_000 });
  } catch (error) {
    if (typeof error.status !== "number") throw error;
  }
  const ran = existsSync(log) && readFileSync(log, "utf8").includes(PUSH.slice(4));
  rmSync(root, { recursive: true, force: true });
  return ran;
}

for (const [name, form] of Object.entries(FORMS)) {
  test(`${name}: a real shell that runs the push is refused by the hook on claude, codex and omp`, async (t) => {
    const ranIn = SHELLS.filter(([, shell]) => pushRuns(shell, form)).map(([label]) => label);
    if (name === ZSH_ONLY && !SHELLS.some(([label]) => label === "zsh 5.9")) return t.skip("zsh is not installed");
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
