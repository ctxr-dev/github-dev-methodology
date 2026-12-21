import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
export const FIXTURE_IDENTITY = { host: "github.com", owner: "ctxr-dev", repo: "gate-fixture" };
const IDENTITY = ["-c", "user.name=Gate Test", "-c", "user.email=gate@example.test", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"];

export const git = (cwd, ...args) => execFileSync("git", [...IDENTITY, ...args], { cwd, encoding: "utf8" }).trim();

export const run = (cwd, command, args, env = {}) => spawnSync(command, args, { cwd, encoding: "utf8", env: { ...process.env, ...env } });

export const tempDir = (prefix = "gate-test-") => realpathSync(mkdtempSync(join(tmpdir(), prefix)));

export function put(root, path, content, mode) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
  if (mode) chmodSync(full, mode);
}

export function fakeBin(dir, name, body = "exit 0") {
  put(dir, name, `#!/bin/sh\n${body}\n`, 0o755);
  return dir;
}

export function weaken(repo, path, pattern, replacement) {
  const file = join(repo.root, path);
  const original = readFileSync(file, "utf8");
  const weakened = original.replace(pattern, replacement);
  if (weakened === original) throw new Error(`nothing to weaken in ${path}`);
  writeFileSync(file, weakened);
}

export const checkoutModule = (repo, name) => import(pathToFileURL(join(repo.root, "tests", "tools", "gate", name)).href);

export const ZERO_DEP_LOCK = {
  package: { name: "fixture-tool", version: "1.0.0", private: true },
  lock: {
    name: "fixture-tool",
    version: "1.0.0",
    lockfileVersion: 3,
    requires: true,
    packages: { "": { name: "fixture-tool", version: "1.0.0" } },
  },
};

const PROCESS_TOOLING = {
  capabilities: ["process/local-gate"],
  prefixes: ["tests/tools/gate", "tests/tools/dev", "tests/tools/openspec", "tests/tools/skills", ".githooks"],
  wave: -1,
  needs: [],
};

export const OWNER_MERGE = [
  "tests/tools/gate/**",
  ".githooks/**",
  "tests/tools/{openspec,skills}/**",
  "openspec/ownership/**",
  "package.json",
  ".github/workflows/**",
];

const STUB_PREFIX_GUARD = `import { execFileSync } from "node:child_process";
export const name = "prefix";
export async function check({ root, base, head, branch }) {
  if (branch !== "feat/x") return ["stub prefix guard: the pull request branch name is missing"];
  const changed = execFileSync("git", ["diff", "--name-only", base + "..." + head], { cwd: root, encoding: "utf8" }).split("\\n");
  return changed.includes("src/outside.mjs") ? ["stub prefix guard: src/outside.mjs is outside the slice"] : [];
}
`;

const REPORT_SCRIPT = `node -e "require('node:fs').writeFileSync(process.env.GATE_REPORT, JSON.stringify({ total: 3, failed: 0, skipped: 0 }))"`;

export const BASE_SCRIPTS = {
  test: "node --test",
  e2e: "node --test",
  "openspec:check": REPORT_SCRIPT,
  mutate: REPORT_SCRIPT,
  "e2e:clients": "node -e 0",
  "e2e:live": "node -e 0",
};

export function makeRepo({ scripts = BASE_SCRIPTS, ownerMerge = OWNER_MERGE, extra = {} } = {}) {
  const base = tempDir();
  const root = join(base, "work");
  const remote = join(base, "remote.git");
  const account = join(base, "account");
  mkdirSync(root);
  mkdirSync(account);
  git(root, "init", "-q", "-b", "main");
  git(base, "init", "-q", "--bare", remote);
  const originUrl = `https://github.com/${FIXTURE_IDENTITY.owner}/${FIXTURE_IDENTITY.repo}.git`;
  git(root, "config", "remote.origin.url", originUrl);
  git(root, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  git(root, "config", `url.${remote}.insteadOf`, originUrl);
  git(root, "config", "core.hooksPath", join(root, ".githooks"));
  for (const folder of [["tests", "tools", "gate"], ["tests", "tools", "dev"], [".githooks"]]) {
    cpSync(join(REPO_ROOT, ...folder), join(root, ...folder), { recursive: true });
  }
  put(root, "package.json", `${JSON.stringify({ name: "fixture", version: "1.0.0", type: "module", scripts }, null, 2)}\n`);
  put(root, "openspec/ownership/process-tooling.json", `${JSON.stringify(PROCESS_TOOLING)}\n`);
  put(root, "openspec/ownership/_lists.json", `${JSON.stringify({ handoff: [], ownerMerge })}\n`);
  put(root, "tests/tools/openspec/guards/prefix.mjs", STUB_PREFIX_GUARD);
  put(root, "tests/tools/openspec/package.json", `${JSON.stringify(ZERO_DEP_LOCK.package)}\n`);
  put(root, "tests/tools/openspec/package-lock.json", `${JSON.stringify(ZERO_DEP_LOCK.lock)}\n`);
  put(root, "src/app.mjs", "export const answer = 42;\n");
  for (const [path, content] of Object.entries(extra)) put(root, path, content);
  const state = join(account, ".calmer", "repos", FIXTURE_IDENTITY.host, FIXTURE_IDENTITY.owner, FIXTURE_IDENTITY.repo);
  const repo = { base, root, remote, account, state, identity: FIXTURE_IDENTITY };
  repo.commit = (message = "change") => {
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", message);
    return git(root, "rev-parse", "HEAD");
  };
  repo.head = () => git(root, "rev-parse", "HEAD");
  repo.commit("initial");
  return repo;
}
