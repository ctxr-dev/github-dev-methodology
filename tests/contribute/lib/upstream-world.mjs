import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createGithubUpstream } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/upstream.mjs";
import { createTransport } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { createFakeGh } from "../../helpers/fake-gh/install.mjs";
import { seedWorld } from "../../helpers/fake-gh/seed.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";

export const UPSTREAM = "ctxr-dev/calmer";
export const FORK = "alice/calmer";
export const CLASSIC = "ghp_SEED";
export const FINE = "github_pat_SEED";
const OUTSIDER = Object.freeze({ admin: false, maintain: false, push: false, triage: false, pull: true });
const GIT_ENV = Object.freeze({ GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });
const ALICE = Object.freeze({ login: "alice", id: 7, name: "Alice" });

export const ownRepo = (slug, extra = {}) => ({ slug, record: { fork: false, private: false, owner: { login: slug.split("/")[0], id: 7, type: "User" }, ...extra } });
export const writesOf = (fake) => fake.calls().filter((entry) => entry.kind === "api" && entry.method !== "GET" && entry.graphql === null);
export const pathsOf = (fake) => fake.calls().map((entry) => entry.path);

function execOf(fake, { token, tokenFails }) {
  const calls = [];
  const reply = (status, stdout = "", stderr = "") => ({ status, signal: null, stdout, stderr, error: null });
  function run(tool, args, options = {}) {
    calls.push({ tool, args, options });
    if (tool === "gh" && args[0] === "auth" && args[1] === "token") return tokenFails ? reply(1, "", "not logged in") : reply(0, `${token}\n`);
    if (tool === "gh") return { signal: null, error: null, ...fake.run(args, { input: options.input ?? "" }) };
    const done = spawnSync("git", args, { cwd: options.cwd, encoding: "utf8", env: { ...process.env, ...GIT_ENV, ...options.env } });
    return reply(done.status, done.stdout, done.stderr);
  }
  return { calls, run, binary: (tool) => `/opt/${tool}` };
}

export function upstreamWorld(t, { contrib = {}, policy = {}, extraRepos = [], token = CLASSIC, tokenFails = false, readyAttempts = 4 } = {}) {
  const world = seedWorld({ viewer: ALICE, repos: [{ slug: UPSTREAM, record: { private: false, permissions: OUTSIDER, policy } }, ...extraRepos], contrib });
  const fake = createFakeGh(t, { world });
  const exec = execOf(fake, { token, tokenFails });
  const runs = [];
  const scheduler = { run: async (spec, execute) => (runs.push(spec), { ...(await execute()), attempts: 1 }) };
  const transport = createTransport({ exec, scheduler, assertSendable: async () => {} });
  const sleeps = [];
  const upstream = createGithubUpstream({ transport, exec, sleep: async (ms) => void sleeps.push(ms), readyAttempts, readyDelayMs: 5 });
  return { fake, exec, runs, sleeps, transport, upstream, gitCalls: () => exec.calls.filter((call) => call.tool === "git") };
}

function git(cwd, ...args) {
  const done = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...GIT_ENV } });
  if (done.status !== 0) throw new Error(`git ${args.join(" ")}: ${done.stderr}`);
  return done.stdout.trim();
}

export function gitWorld(t) {
  const root = tmpDir(t, "ct-upstream-");
  const forkRepo = join(root, "fork.git");
  const clone = join(root, "clone");
  git(root, "init", "-q", "--bare", "-b", "main", forkRepo);
  git(root, "init", "-q", "-b", "main", clone);
  for (const [key, value] of [["user.name", "Alice"], ["user.email", "alice@example.test"], [`url.${forkRepo}.insteadOf`, `https://github.com/${FORK}.git`]]) git(clone, "config", key, value);
  const commit = (name) => {
    writeFileSync(join(clone, name), `${name}\n`);
    git(clone, "add", name);
    git(clone, "commit", "-q", "-m", name);
    return git(clone, "rev-parse", "HEAD");
  };
  return { clone, forkRepo, commit, git: (...args) => git(clone, ...args), forkRefs: () => git(forkRepo, "for-each-ref", "--format=%(refname) %(objectname)") };
}
