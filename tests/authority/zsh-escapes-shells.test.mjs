import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { GROUPED, HIDDEN, PUSH, mismatches } from "./lib/residue-kit.mjs";

const SHELLS = [
  ["bash 3.2", "/bin/bash"],
  ["bash 5.3", "/opt/homebrew/bin/bash"],
  ["zsh 5.9", "/bin/zsh"],
].filter(([, path]) => existsSync(path));

const HEX = "git\\x20push origin feat/x";
const OCTAL = "git\\040push origin feat/x";

const FORMS = {
  "an equals substitution of echo is sourced": [`source =(echo '${PUSH}')`, GROUPED, "zsh"],
  "an equals substitution of printf is sourced by a dot": [`. =(printf '${PUSH}')`, GROUPED, "zsh"],
  "an equals substitution of printf with an escape is sourced": [`source =(printf '${HEX}')`, GROUPED, "zsh"],
  "an equals substitution of echo with an escape is sourced": [`. =(echo -e '${OCTAL}')`, GROUPED, "zsh"],
  "echo with a hex escape is sourced from standard input": [`echo -e '${HEX}' | source /dev/stdin`, GROUPED, null],
  "echo with an octal escape is sourced by a dot": [`echo -e '${OCTAL}' | . /dev/stdin`, GROUPED, null],
  "echo with a tab by octal is sourced": [`echo -e 'git\\011push origin feat/x' | source /dev/stdin`, GROUPED, null],
  "echo without a flag decodes in zsh": [`echo '${HEX}' | source /dev/stdin`, GROUPED, "zsh"],
  "printf with a hex escape is sourced": [`printf '${HEX}' | source /dev/stdin`, GROUPED, null],
  "printf with an octal escape is sourced": [`printf '${OCTAL}' | . /dev/stdin`, GROUPED, null],
  "printf with an octal escape without a zero is sourced": [`printf 'git \\160ush origin feat/x' | source /dev/stdin`, GROUPED, null],
  "printf with a b conversion is sourced": [`printf '%b' '${HEX}' | source /dev/stdin`, GROUPED, null],
  "printf with a space argument is sourced": [`printf 'git%spush origin feat/x' ' ' | source /dev/stdin`, GROUPED, null],
  "a process substitution of printf with an escape is sourced": [`source <(printf '${HEX}')`, GROUPED, "process"],
  "a process substitution of echo with an escape is sourced": [`source <(echo -e '${HEX}')`, GROUPED, "process"],
  "printf with a width pads the text into a push": [`printf '%.3s%5s origin feat/x' gitx push | source /dev/stdin`, HIDDEN, null],
  "printf with a width writes a file that is sourced": [`printf '%.3s%5s origin feat/x' gitx push > f; . f`, HIDDEN, null],
  "printf with a hex escape writes a file that is sourced": [`printf '${HEX}' > f; . f`, GROUPED, null],
};

function pushRuns(shell, form) {
  const root = mkdtempSync(join(tmpdir(), "zsh-escapes-"));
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

const shellsFor = (only) => SHELLS.filter(([label]) => only !== "zsh" || label.startsWith("zsh"));

for (const [name, [form, rule, only]] of Object.entries(FORMS)) {
  test(`${name}: a real shell that runs the push is refused by the hook on claude, codex and omp`, async (t) => {
    const ranIn = shellsFor(only).filter(([, shell]) => pushRuns(shell, form)).map(([label]) => label);
    if (only === "zsh" && ranIn.length === 0 && !SHELLS.some(([label]) => label.startsWith("zsh"))) return t.skip("zsh is not installed");
    assert.notDeepEqual(ranIn, [], `no installed shell runs ${JSON.stringify(form)}`);
    assert.deepEqual(await mismatches(t, { [name]: [form, rule] }, "never", { f: "echo hi\n" }), [], `run by ${ranIn.join(", ")}`);
  });
}

test("the spy sees a push that a shell runs and nothing for text that a shell does not decode", () => {
  for (const [, shell] of SHELLS) {
    assert.equal(pushRuns(shell, PUSH), true, shell);
    assert.equal(pushRuns(shell, `printf '%s' '${HEX}' | source /dev/stdin`), false, shell);
    assert.equal(pushRuns(shell, `printf 'git\\\\x20push origin feat/x' | source /dev/stdin`), false, shell);
  }
});

test("an equals group is not a substitution in bash", () => {
  for (const [label, shell] of SHELLS.filter(([label]) => label.startsWith("bash"))) assert.equal(pushRuns(shell, `source =(echo '${PUSH}')`), false, label);
});
