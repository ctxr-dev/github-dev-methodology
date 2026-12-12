import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { createKit } from "../../../plugins/calmer/skills/calmer/scripts/core/worktrees/kit.mjs";
import { seededMasker } from "../../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir, writeFiles } from "../../seams/lib/tmp.mjs";

const IDENTITY = ["-c", "user.name=Wt Test", "-c", "user.email=wt@example.test", "-c", "commit.gpgsign=false"];
const which = (name) => execFileSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();

export const git = (cwd, ...args) => execFileSync("git", [...IDENTITY, ...args], { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } }).trim();

export const publish = (repo) => git(repo, "update-ref", "refs/remotes/origin/main", "refs/heads/main");

export const SESSION_A = Object.freeze({ client: "claude", id: "sess-A", agentKind: "main", parentId: null });
export const SESSION_B = Object.freeze({ client: "omp", id: "sess-B", agentKind: "main", parentId: null });
export const GONE_PROCESS = Object.freeze({ pid: 2147483000, start: "gone" });

let toolPaths = null;
let seed = null;

const toolPathsJson = () => (toolPaths ??= JSON.stringify({ git: which("git"), ps: which("ps") }));

function seedRoot() {
  if (seed !== null) return seed;
  const root = realpathSync(mkdtempSync(join(tmpdir(), "wt-seed-")));
  process.once("exit", () => rmSync(root, { recursive: true, force: true }));
  const bare = join(root, "origin.git");
  const repo = join(root, "repo");
  git(root, "init", "-q", "--bare", "-b", "main", bare);
  writeFiles(repo, { "README.md": "hello\n", ".gitignore": "node_modules\n.env\n" });
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "first");
  git(repo, "remote", "add", "origin", bare);
  git(repo, "push", "-q", "origin", "main");
  git(repo, "remote", "set-head", "origin", "main");
  seed = root;
  return root;
}

export function makeEnv(t, { origin = "https://github.com/acme/widgets.git" } = {}) {
  const base = tmpDir(t, "wt-");
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  writeFiles(home, { "state/tool-paths": toolPathsJson() });
  const exec = createExec({ home, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  const masker = seededMasker();
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker });
  const bare = join(base, "origin.git");
  const repo = join(base, "repo");
  cpSync(seedRoot(), base, { recursive: true });
  git(repo, "remote", "set-url", "origin", origin ?? bare);
  const clock = { now: Date.parse("2026-12-01T06:00:00Z") };
  const runtime = (session = SESSION_A, extra = {}) => ({
    home, cwd: repo, env: {}, exec, atomic, masker, session, now: () => clock.now, accountHome: join(base, "account"), config: (key) => (key === "worktrees.copy_list" ? [] : undefined), ...extra,
  });
  return { base, home, repo, bare, exec, atomic, masker, clock, runtime, kit: (session, extra) => createKit(runtime(session, extra)) };
}
