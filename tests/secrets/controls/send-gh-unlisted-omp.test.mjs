import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createExtension } from "../../../plugins/calmer/omp/extension.js";
import { start } from "../../../plugins/calmer/omp/stage2.js";
import { bashCall, fakeCtx, fakePi, makeAccount } from "../../launcher/lib/omp-tree.mjs";
import { homeWithMerge } from "../../launcher/lib/scoped-home.mjs";
import { SEED } from "../../seams/lib/masker.mjs";

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test" };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: GIT_ENV, stdio: "pipe" });

const SECRET_FORMS = [
  `gh discussion create --title x --body "note ${SEED}"`,
  `gh label create x --description "note ${SEED}"`,
  `gh project item-edit --id 1 --field-id 2 --text "note ${SEED}"`,
  `gh workflow run w.yml -f note=${SEED}`,
  `gh variable set X --body "${SEED}"`,
  "gh discussion comment 5 -F t.txt",
  "gh label create y --description-file t.txt",
];
const CLEAN_FORMS = ["gh pr view 5", "gh run list", "gh discussion create --title x --body fine"];

async function ompWorld(t) {
  const omp = makeAccount(t);
  const root = realpathSync(mkdtempSync(join(tmpdir(), "omp-ghv-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = join(root, "work");
  mkdirSync(work);
  git(work, "init", "-q", "-b", "main");
  writeFileSync(join(work, "README.md"), "hello\n");
  writeFileSync(join(work, "t.txt"), `note ${SEED}\n`);
  git(work, "add", "-A");
  git(work, "commit", "-q", "-m", "first");
  git(work, "remote", "add", "origin", "https://github.com/o/r.git");
  mkdirSync(join(omp.home, "state"), { recursive: true });
  writeFileSync(join(omp.home, "state", "tool-paths"), JSON.stringify({ git: execFileSync("which", ["git"], { encoding: "utf8" }).trim() }));
  await homeWithMerge(omp.home, "ask");
  const pi = fakePi();
  let stage = null;
  const extension = createExtension({ loadStageTwo: async (options) => (stage = await start({ ...options, account: omp.account, cwd: work, env: {} })) });
  await extension(pi);
  t.after(() => stage?.close());
  const call = (command) => pi.handlers.tool_call[0](bashCall(command), fakeCtx({ cwd: work }));
  return { call };
}

test("a seeded token in the text or in a file of a gh call outside the send groups is blocked on OMP without the token in the reason", async (t) => {
  const { call } = await ompWorld(t);
  for (const command of SECRET_FORMS) {
    const verdict = await call(command);
    assert.equal(verdict?.block, true, command);
    assert.match(String(verdict.reason), /^send-secret:/, command);
    assert.ok(!String(verdict.reason).includes(SEED), command);
  }
});

test("a read-only gh call and a clean text are not stopped on OMP by the secret scan", async (t) => {
  const { call } = await ompWorld(t);
  for (const command of CLEAN_FORMS) {
    const verdict = await call(command);
    assert.ok(!/secret/i.test(String(verdict?.reason ?? "")), `${command}: ${verdict?.reason}`);
  }
});
