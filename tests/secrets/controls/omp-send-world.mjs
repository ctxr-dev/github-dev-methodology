import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createExtension } from "../../../plugins/calmer/omp/extension.js";
import { start } from "../../../plugins/calmer/omp/stage2.js";
import { bashCall, fakeCtx, fakePi, makeAccount } from "../../launcher/lib/omp-tree.mjs";
import { homeWithMerge } from "../../launcher/lib/scoped-home.mjs";

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test" };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env: GIT_ENV, stdio: "pipe" });

export async function ompSendWorld(t) {
  const omp = makeAccount(t);
  const root = realpathSync(mkdtempSync(join(tmpdir(), "omp-send-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = join(root, "work");
  mkdirSync(work);
  git(work, "init", "-q", "-b", "main");
  writeFileSync(join(work, "README.md"), "hello\n");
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
  const call = (command) => pi.handlers.tool_call[0](bashCall(command), fakeCtx({ cwd: work, hasUI: false }));
  return { call, work };
}
