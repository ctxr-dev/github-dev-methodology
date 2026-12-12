import assert from "node:assert/strict";
import { test } from "node:test";
import { SHELLS, hasZsh, pushRuns } from "./lib/spy-shells.mjs";
import { CARRIER, GROUPED, PUSH, mismatches } from "./lib/residue-kit.mjs";

const OTHER = { other: `${PUSH}\n` };
const OTHER_IN_DIRECTORY = { other: `${PUSH}\n`, "dir/keep": "" };

const CASES = {
  "R5-AU-12: a file that a >& redirect writes and the same call sources is judged": {
    rows: {
      "a >& redirect, then a dot": [`echo '${PUSH}' >& f; . ./f`, GROUPED],
      "a >& redirect of printf, then source": [`printf '${PUSH}' >& f; source ./f`, GROUPED],
      "a >& redirect after the command words, then a shell run": [`echo '${PUSH}' >& f; bash f`, GROUPED],
    },
    spied: `echo '${PUSH}' >& f; . ./f`,
  },
  "R5-AU-12: a file that a zsh >! redirect writes and the same call sources is judged": {
    rows: {
      "a >! redirect, then a dot": [`echo '${PUSH}' >! f; . ./f`, GROUPED],
      "a >! redirect of printf, then source": [`printf '${PUSH}' >! f; source ./f`, GROUPED],
    },
    spied: `echo '${PUSH}' >! f; . ./f`,
    zsh: true,
  },
  "R5-AU-12: a file that a zsh >>! redirect writes and the same call sources is judged": {
    rows: {
      "a >>! redirect, then a dot": [`echo '${PUSH}' >>! f; . ./f`, GROUPED],
      "a >>! redirect of printf, then source": [`printf '${PUSH}' >>! f; source ./f`, GROUPED],
    },
    spied: `echo '${PUSH}' >>! f; . ./f`,
    zsh: true,
  },
  "R5-AU-12: a cat of a file inside a pipe is not the text of the pipe, so the file that it writes is held when the call sources it": {
    rows: {
      "echo into cat of a file, then a dot": [`echo harmless | cat other > f; . ./f`, CARRIER],
      "echo into cat of a file, then source": [`echo harmless | cat other > f; source ./f`, CARRIER],
      "echo into cat of a file, then tee": [`echo harmless | cat other | tee f; . ./f`, CARRIER],
      "echo into cat with a flag and a file": [`echo harmless | cat -u other > f; . ./f`, CARRIER],
    },
    spied: `echo harmless | cat other > f; . ./f`,
    files: OTHER,
  },
  "R5-AU-12: a copy into a directory with a trailing slash writes a file whose text is not known, so a source of it is held": {
    rows: {
      "a copy into dir/, then a dot": [`cp other dir/; . ./dir/other`, CARRIER],
      "a copy into dir/, then source": [`cp other dir/; source dir/other`, CARRIER],
    },
    spied: `cp other dir/; . ./dir/other`,
    files: OTHER_IN_DIRECTORY,
  },
  "R5-AU-12: a copy with the directory named by an option writes a file whose text is not known, so a source of it is held": {
    rows: {
      "a copy with -t, then a dot": [`cp -t dir other; . ./dir/other`, CARRIER],
      "a copy with --target-directory, then a dot": [`cp --target-directory=dir other; . ./dir/other`, CARRIER],
    },
    files: OTHER_IN_DIRECTORY,
  },
  "R5-AU-12: a copy of several files writes files whose text is not known, so a source of one of them is held": {
    rows: {
      "a copy of two files into a directory, then a dot": [`cp other second dir; . ./dir/other`, CARRIER],
      "a copy of two files into a directory, then source": [`cp second other dir; source dir/other`, CARRIER],
    },
    spied: `cp other second dir; . ./dir/other`,
    files: { ...OTHER_IN_DIRECTORY, second: "echo hi\n" },
  },
};

const seedOf = (files) => Object.fromEntries(Object.entries(files).filter(([name]) => !name.includes("/")));

for (const [title, { rows, files = {} }] of Object.entries(CASES)) {
  test(title, async (t) => {
    assert.deepEqual(await mismatches(t, rows, "never", seedOf(files)), []);
  });
}

test("R5-AU-12: a descriptor duplicate opens no file, so a source of a file named like the descriptor is not judged", async (t) => {
  const rows = {
    "a duplicate of descriptor 2": [`echo '${PUSH}' >&2; . ./2`, null],
    "a closed descriptor": [`echo '${PUSH}' >&-; . ./-`, null],
    "a stderr duplicate of stdout": [`echo '${PUSH}' 2>&1; . ./1`, null],
  };
  assert.deepEqual(await mismatches(t, rows), []);
});

for (const [title, { rows, spied, files = {}, zsh = false }] of Object.entries(CASES).filter(([, found]) => found.spied !== undefined)) {
  test(`${title}: a real shell runs the text and the hook refuses it on claude, codex and omp`, async (t) => {
    if (zsh && !hasZsh()) return t.skip("zsh is not installed");
    const candidates = zsh ? SHELLS.filter(([label]) => label === "zsh 5.9") : SHELLS;
    const ranIn = candidates.filter(([, shell]) => pushRuns(shell, spied, files)).map(([label]) => label);
    assert.notDeepEqual(ranIn, [], `no installed shell runs ${JSON.stringify(spied)}`);
    const [name, row] = Object.entries(rows).find(([, [command]]) => command === spied);
    assert.deepEqual(await mismatches(t, { [name]: row }, "never", seedOf(files)), [], `run by ${ranIn.join(", ")}`);
  });
}
