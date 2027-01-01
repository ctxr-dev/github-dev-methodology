import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { gitConfigRecordPath, loadGitConfigRecord, updateGitConfigRecord } from "../../plugins/calmer/skills/calmer/scripts/core/authority/git-config-record.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";

const made = [];
const tmp = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "calmer-gcr-update-")));
  made.push(dir);
  return dir;
};
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const GLOBAL = "/h/.gitconfig";
const OTHER = "/h/other.gitconfig";
const atomicOf = () => createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });

function gitNaming(file, calls = []) {
  return {
    run: (tool, args, options) => {
      calls.push(`${tool} ${args.join(" ")} @ ${options.cwd}`);
      const named = file !== null && args.join(" ") === "var GIT_CONFIG_GLOBAL";
      return named ? { status: 0, stdout: `${file}\n` } : { status: 1, stdout: "" };
    },
  };
}

const update = (home, exec, extra = {}) => updateGitConfigRecord({ atomic: atomicOf(), home, exec, cwd: "/repo", account: "/h", exists: () => false, ...extra });
const recorded = (home) => loadGitConfigRecord({ atomic: atomicOf(), home });

test("it writes the record when git names a config file and no record exists", async () => {
  const home = tmp();
  assert.equal(await update(home, gitNaming(GLOBAL)), true);
  assert.deepEqual(recorded(home), { status: "ok", files: [GLOBAL] });
});

test("it leaves a record that matches what git reports and says it wrote nothing", async () => {
  const home = tmp();
  await update(home, gitNaming(GLOBAL));
  assert.equal(await update(home, gitNaming(GLOBAL)), false);
  assert.deepEqual(recorded(home), { status: "ok", files: [GLOBAL] });
});

test("it replaces a record that differs from what git reports now", async () => {
  const home = tmp();
  await update(home, gitNaming(GLOBAL));
  assert.equal(await update(home, gitNaming(OTHER)), true);
  assert.deepEqual(recorded(home), { status: "ok", files: [OTHER] });
});

test("it writes no record when git names no config file", async () => {
  const home = tmp();
  assert.equal(await update(home, gitNaming(null)), false);
  assert.equal(recorded(home).status, "missing");
  assert.equal(gitConfigRecordPath(home).startsWith(home), true);
});

test("it writes no record when the run was cut, because the list may be partial", async () => {
  const home = tmp();
  assert.equal(await update(home, gitNaming(GLOBAL), { wasCut: () => true }), false);
  assert.equal(recorded(home).status, "missing");
});

test("it asks git each question once and always from the folder it was given", async () => {
  const home = tmp();
  const calls = [];
  await update(home, gitNaming(GLOBAL, calls));
  assert.equal(calls.length, new Set(calls).size);
  assert.equal(calls.every((call) => call.endsWith(" @ /repo")), true);
});

test("it answers false and throws nothing when git cannot be run", async () => {
  const home = tmp();
  const exec = { run: () => { throw new Error("git is not recorded"); } };
  const outcome = await update(home, exec).then((wrote) => ({ wrote }), (error) => ({ error: error.message }));
  assert.deepEqual(outcome, { wrote: false });
  assert.equal(recorded(home).status, "missing");
});
