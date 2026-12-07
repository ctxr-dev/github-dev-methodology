import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { ON_DISK_VERSION } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { switchFile } from "../../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { readSwitches } from "../../../plugins/calmer/skills/calmer/scripts/core/switch.mjs";

const GIT = execFileSync("which", ["git"], { encoding: "utf8" }).trim();

export const NOREPLY = "424242+patricia-pat@users.noreply.github.com";
export const OFFSET_DATE = "2026-12-01T10:00:00+0200";
export const UTC_DATE = "2026-12-01T10:00:00+0000";
export const DISCLOSURE = "Assisted-by: claude:opus";
const FIXED_DATES = { GIT_AUTHOR_DATE: UTC_DATE, GIT_COMMITTER_DATE: UTC_DATE };

export function sandbox(t, label = "w") {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `calmer-ct-${label}-`)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function put(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

export const fixtureEnv = (home) => ({ PATH: process.env.PATH, HOME: home, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", LANG: "C", TZ: "UTC" });

export const git = (cwd, args, env = {}, input = undefined) => execFileSync(GIT, args, { cwd, env: { ...fixtureEnv(cwd), ...env }, encoding: "utf8", input }).trim();

export function execFor(home, env = {}) {
  put(join(home, "state", "tool-paths"), JSON.stringify({ git: GIT }));
  return createExec({ home, env: { PATH: process.env.PATH, LANG: "C", ...env } });
}

export function world(t, { env = {}, user = "patricia", name = "Real Person", email = "real.person@acme.test", gitconfig } = {}) {
  const acct = sandbox(t, "acct");
  const home = sandbox(t, "home");
  put(join(acct, ".gitconfig"), gitconfig ?? `[user]\n\tname = ${name}\n\temail = ${email}\n`);
  const exec = execFor(home, env);
  const who = { home: acct, user };
  return { acct, home, exec, who, ports: { home, exec, env, who, sessionRoot: null } };
}

export function layerAt(home, scope, relative, set, extra = {}) {
  return put(join(home, ...relative, "config.json"), JSON.stringify({ v: 2, scope, set, ...extra }));
}

export function repoAt(t, { email, name = "Local Person", label = "session" } = {}) {
  const dir = sandbox(t, label);
  git(dir, ["init", "-q", "-b", "main"]);
  if (email !== undefined) git(dir, ["config", "user.email", email]);
  if (email !== undefined) git(dir, ["config", "user.name", name]);
  return dir;
}

export function contribution(t, options = {}) {
  const w = world(t, options);
  const clone = join(w.home, "clones", "github.com", "ctxr-dev", "calmer");
  put(join(clone, "README.md"), "calmer\n");
  git(clone, ["init", "-q", "-b", "main"]);
  for (const [key, value] of [["user.name", NOREPLY], ["user.email", NOREPLY], ["commit.gpgsign", "false"], ["tag.gpgsign", "false"]]) git(clone, ["config", key, value]);
  git(clone, ["add", "-A"]);
  git(clone, ["commit", "-q", "-m", "chore: start"], FIXED_DATES);
  const base = git(clone, ["rev-parse", "HEAD"]);
  const worktree = join(sandbox(t, "wt"), "fix");
  git(clone, ["worktree", "add", "-q", "-b", "fix/x", worktree]);
  const commit = ({ file = "a.txt", text = "a\n", message = `fix: a thing\n\n${DISCLOSURE}`, env = {} } = {}) => {
    put(join(worktree, file), text);
    git(worktree, ["add", "-A"]);
    git(worktree, ["commit", "-q", "-m", message], { ...FIXED_DATES, ...env });
    return git(worktree, ["rev-parse", "HEAD"]);
  };
  const check = (overrides = {}) => ({ exec: w.exec, env: w.ports.env, who: w.who, worktree, base, head: "HEAD", noreply: NOREPLY, ...overrides });
  return { ...w, clone, worktree, base, commit, check };
}

const HOUR_MS = 3_600_000;

export function switchesOn(home) {
  const until = new Date(Date.now() + HOUR_MS).toISOString();
  put(switchFile(home), JSON.stringify({ v: ON_DISK_VERSION, guard: { until }, secrets: { until } }));
  const state = readSwitches({ home });
  assert.deepEqual([state.guard.active, state.secrets.active], [true, true], "the switch file must be active, or the test proves nothing");
}
