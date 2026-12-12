import { join } from "node:path";
import { answers, ok } from "../../scenarios/lib/cli.mjs";
import { installDataset } from "../../scenarios/lib/secrets-data.mjs";
import { createWorld } from "../../scenarios/lib/world.mjs";
import { TOKENS, installContribGh } from "./gh-token.mjs";

export const UPSTREAM_SLUG = "ctxr-dev/calmer";
export const USER_SLUG = "acme/widgets";
export const LOGIN = "octo-contrib";
export const VIEWER_ID = 7777;
export const NOREPLY = `${VIEWER_ID}+${LOGIN}@users.noreply.github.com`;
export const FORK_SLUG = `${LOGIN}/calmer`;
export const KEY = "FIX-1";
export const BRANCH = "fix/fix-1";
export const DRIFT_ID = "gh@9.9.9";

const READ_ONLY = Object.freeze({ admin: false, maintain: false, push: false, triage: false, pull: true });
const UPSTREAM_FILES = Object.freeze({
  "README.md": "# Fixture upstream\n",
  "package.json": '{ "name": "fixture-upstream", "type": "module" }\n',
  "src/answer.mjs": "export const answer = 41;\n",
});

export const USER_NAMES = Object.freeze({
  file: "billing-vault/rotate-keys.mjs",
  subject: "Rotate the billing vault keys",
  branch: "feature/refund-engine",
});

const userFiles = () => ({ "README.md": "widgets service\n", [USER_NAMES.file]: "export const rotate = () => 'vault';\n" });

function seedUserHistory(world, user) {
  world.gitOk(["checkout", "-q", "-b", USER_NAMES.branch], { cwd: user.dir });
  world.gitOk(["commit", "-q", "--allow-empty", "-m", USER_NAMES.subject], { cwd: user.dir });
  world.gitOk(["checkout", "-q", "main"], { cwd: user.dir });
}

function seedUpstream(world, upstream) {
  const tip = world.gitOk(["rev-parse", "HEAD"], { cwd: upstream.dir });
  world.gh.update((state) => {
    state.repos[UPSTREAM_SLUG].tip = tip;
  });
  return tip;
}

export function moveUpstream(world, upstream, { name = "src/other.mjs", text = "export const other = 1;\n", subject = "feat: add other" } = {}) {
  world.gitOk(["checkout", "-q", "main"], { cwd: upstream.dir });
  world.run("sh", ["-c", `mkdir -p "$(dirname ${JSON.stringify(name)})" && printf %s ${JSON.stringify(text)} > ${JSON.stringify(name)}`], { cwd: upstream.dir });
  world.gitOk(["add", "-A"], { cwd: upstream.dir });
  world.gitOk(["commit", "-q", "-m", subject], { cwd: upstream.dir });
  world.gitOk(["push", "-q", "origin", "main"], { cwd: upstream.dir });
  return seedUpstream(world, upstream);
}

export async function createContribWorld(t, { token = "classic", policy = {}, permissions = {}, contrib = {}, otherRepos = [] } = {}) {
  const record = { private: false, permissions: { ...READ_ONLY, ...permissions }, policy };
  const world = createWorld(t, { slugs: [USER_SLUG, { slug: UPSTREAM_SLUG, record }, ...otherRepos], seed: { viewer: { login: LOGIN, id: VIEWER_ID } } });
  world.gh.update((state) => {
    state.contrib = { ...contrib };
  });
  await installDataset(world);
  const user = world.repo(USER_SLUG, { files: userFiles() });
  seedUserHistory(world, user);
  const upstream = world.repo(UPSTREAM_SLUG, { files: UPSTREAM_FILES });
  const tip = seedUpstream(world, upstream);
  const fork = world.sandbox.addOrigin(FORK_SLUG);
  installContribGh(world, { token: TOKENS[token] });
  ok(world.calmer(["init", "--answers", answers()], { cwd: user.dir }), "init in the user repository");
  const worktreeTree = join(world.worktreesRoot, "github.com", "ctxr-dev", "calmer");
  return { world, user, upstream, fork, tip, clone: join(world.home, "clones", "github.com", "ctxr-dev", "calmer"), worktreeTree, worktree: join(worktreeTree, BRANCH.replace("/", "-")) };
}
