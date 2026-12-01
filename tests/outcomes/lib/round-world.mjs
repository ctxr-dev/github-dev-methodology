import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeProvider } from "../../helpers/fake-provider.mjs";
import { createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { PEOPLE, POLICY, REVIEWERS, baseSnapshot } from "./world.mjs";

export const NOW_MS = Date.parse("2026-12-01T10:00:00.000Z");
export const PULL = 7;
const OLD = "b".repeat(40);
const masker = { mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) };

function git(cwd, ...args) {
  const env = { ...process.env };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[key];
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd, encoding: "utf8", env }).trim();
}

const thread = (id, author, extra = {}) => ({ id, author, resolved: false, outdated: false, lastAuthor: author, commenters: [author], severity: "top", ...extra });

export function roundWorld(t, { texts = {}, runs = [{ runId: 101, name: "lint", state: "completed", result: "failure", attempt: 1, failureClass: "infra" }], resolvePerson = false, origin = "https://github.com/o/r.git", slug = "o/r" } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "pr-round-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, "home");
  const repo = join(dir, "repo");
  mkdirSync(join(home, "state"), { recursive: true });
  const which = (name) => execFileSync("sh", ["-c", "command -v " + name], { encoding: "utf8" }).trim();
  writeFileSync(join(home, "state", "tool-paths"), JSON.stringify({ git: which("git"), ps: which("ps") }));
  const exec = createExec({ home, env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  mkdirSync(join(repo, "src"), { recursive: true });
  git(repo, "init", "-q");
  writeFileSync(join(repo, "src/a.mjs"), "export const a = 1;\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "first");
  const first = git(repo, "rev-parse", "HEAD");
  writeFileSync(join(repo, "src/b.mjs"), "export const b = 2;\n");
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", "second");
  const head = git(repo, "rev-parse", "HEAD");
  git(repo, "remote", "add", "origin", origin);
  const id = "github.com/" + slug + "#" + PULL;
  const snapshot = {
    ...baseSnapshot(), id, headSha: head, mergeState: "blocked", review: { nodeId: "PR_node_7" },
    reviews: [{ author: PEOPLE.dana, state: "changes_requested", sha: OLD, at: "2026-12-01T08:00:00.000Z" }],
    threads: [thread("T1", PEOPLE.dana), thread("T2", PEOPLE.dana), thread("B1", PEOPLE.bot, { outdated: true, severity: "lower" }), thread("P1", PEOPLE.dana, { outdated: true })],
  };
  const provider = createFakeProvider({ snapshots: { [id]: snapshot }, texts });
  const changeHost = { ...provider.changeHost, checks: async (...args) => {
    provider.calls.push({ name: "changeHost.checks", args });
    return runs;
  } };
  const output = [];
  const ctx = {
    cwd: repo, home, exec, session: "sess-1", now: () => NOW_MS, masker, changeHost, assertSendable: async () => {}, isTerminal: false, login: "octo",
    reviewers: { dana: REVIEWERS.dana }, policy: POLICY, output: { line: async (text) => output.push(text) },
    config: (key) => (key === "permissions.resolve_person_threads" ? resolvePerson : null),
  };
  const repliesFile = (list) => {
    const path = join(dir, "replies.json");
    writeFileSync(path, JSON.stringify(list));
    return path;
  };
  const sends = () => provider.calls.map((call) => call.name).filter((name) => ["changeHost.reply", "changeHost.resolveThread", "changeHost.requestReviews", "changeHost.rerunChecks"].includes(name));
  return { dir, home, repo, head, first, snapshot, provider, changeHost, ctx, output, repliesFile, sends };
}
