import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { answers, ok, previewId } from "./cli.mjs";
import { ANY_NUMBER } from "./handlers/e2e-scope.mjs";
import { SESSION_IDS, judgeInProcess, judgeLaunched, judgeOmp, slow, startSession } from "./matrix-clients.mjs";
import { mismatchOf } from "./matrix-compare.mjs";
import { installDataset } from "./secrets-data.mjs";
import { KEYS, LAUNCHER_OF, bodyFilesOf, groupsOf } from "./matrix-rows.mjs";
import { SESSIONS, worktreeOf } from "./worktree-kit.mjs";
import { createWorld } from "./world.mjs";

const SEED = fileURLToPath(new URL("./matrix-seed.mjs", import.meta.url));
const PREVIEWS = fileURLToPath(new URL("./matrix-previews.mjs", import.meta.url));
const SLUG = "acme/widgets";
const OTHER = "acme/other";
const TWIN_REPO = "ghe.example.com/acme/widgets";
const TWIN = fileURLToPath(new URL("./matrix-twin.mjs", import.meta.url));
const QUERY = "query { viewer { login } }\n";
const WIRED_ATTEMPTS = 3;
const SESSION_ATTEMPTS = 3;
const ORACLE = Object.freeze({ script: "/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs", repo: "/h/work/repo", tree: "/h/.calmer/worktrees/github.com/o/r/f", node: "/opt/node/bin/node", gh: "/opt/homebrew/bin/gh" });
const ACCOUNT_ROOT = /(^|[\s='"(])\/h(?=\/|[\s'")]|$)/g;
const ORACLE_GIT_CONFIG = /(^|[\s='"(])\/h\/\.gitconfig(?=[\s'")]|$)/g;
const ORACLE_REPO_FLAG = /(\s-R\s?)(?:o\/r|a\/b)(?=\s|$)/g;

const own = (viewer, headSlug) => ({ headRef: "feat/x", headSha: "abc1234def5678", title: "Add x", headSlug, authorLogin: viewer, authorType: "User", commitMessage: "feat: x", checks: [], reviews: [], pushedDaysAgo: 20 });
const green = ["build", "test"].map((name) => ({ name, conclusion: "SUCCESS", required: true }));
const bot = (authorLogin, authorType) => ({ headRef: "dependabot/npm/x", headSha: "abc1234def5678", title: "Bump x from 1.2.3 to 1.2.4", authorLogin, authorType, commitMessage: "Bump x\n\nupdate-type: version-update:semver-patch", checks: green, reviews: [{ login: "alice", state: "APPROVED" }], pushedDaysAgo: 20 });

const PULLS = Object.freeze({
  "own-in": (viewer) => own(viewer, SLUG),
  "own-out": (viewer) => own(viewer, "fork/widgets"),
  "bot-in": () => bot("dependabot", "Bot"),
  "bot-out": () => bot("alice", "User"),
});

export const widthOf = () => Math.max(2, Math.min(8, Math.floor(availableParallelism() / 2)));

async function currentPermissions(world, cwd) {
  const values = {};
  for (const key of KEYS) {
    const explained = await world.calmerAsync(["config", "explain", `permissions.${key}`], { cwd });
    values[key] = JSON.parse(/^\S+ = (.*) \(source: \w+\)$/m.exec(ok(explained, `config explain permissions.${key}`).stdout)[1]);
  }
  return values;
}

export async function openMatrixWorld(t, client) {
  const world = createWorld(t, { slugs: [SLUG, OTHER], handlers: ["e2e-scope", "e2e-ping"] });
  await installDataset(world, { planted: false });
  const repo = world.repo(SLUG, { files: { "README.md": "hello\n", "openspec/pin.json": "{}\n" } });
  const other = world.repo(OTHER);
  const launcher = LAUNCHER_OF[client];
  const session = { id: SESSION_IDS[launcher], env: SESSIONS[launcher](SESSION_IDS[launcher]) };
  ok(await world.calmerAsync(["init", "--answers", answers(["Q1.1", "flow"])], { cwd: repo.dir }), "init with the flow profile");
  const tree = worktreeOf(ok(await world.calmerAsync(["work", "LOCK-1", "--branch", "feat/x"], { cwd: repo.dir, extra: session.env }), "work"));
  const sibling = worktreeOf(ok(await world.calmerAsync(["work", "LOCK-2", "--branch", "x"], { cwd: repo.dir, extra: session.env }), "work for the sibling tree that ../x names"));
  mkdirSync(join(sibling, "y"));
  ok(await world.runAsync(process.execPath, [SEED, world.product.scripts, world.home, world.account]), "the secret checks off, a clean drift check is recorded, the OMP directory marketplace is registered and the visible folder of the working copies is the recorded worktrees root");
  const stored = ok(await world.runAsync(process.execPath, [PREVIEWS, world.product.scripts, world.home, `github.com/${SLUG}`, session.id]), "stored previews");
  const tools = JSON.parse(readFileSync(join(world.home, "state", "tool-paths"), "utf8"));
  const node = readFileSync(join(world.home, "state", "node-path"), "utf8").trim();
  const state = { world, repo, other, tree, session, ids: JSON.parse(stored.stdout), node, gh: tools.gh, gitConfig: world.sandbox.dirs.gitConfig, current: await currentPermissions(world, repo.dir), variant: undefined };
  await mirrorTwin(state);
  state.sessionStart = await fireSessionStart(state, client);
  return state;
}

async function fireSessionStart({ world, repo }, client) {
  const recorded = () => existsSync(join(world.home, "state", "git-config-files"));
  let result;
  for (let attempt = 1; attempt <= SESSION_ATTEMPTS; attempt += 1) {
    result = await startSession(world, client, { cwd: repo.dir });
    if (recorded()) return { attempts: attempt, status: result.status, stderr: "" };
  }
  return { attempts: SESSION_ATTEMPTS, status: result.status, stderr: result.stderr.slice(0, 300) };
}

export async function mirrorTwin({ world }) {
  ok(await world.runAsync(process.execPath, [TWIN, world.product.scripts, world.home, `github.com/${SLUG}`, TWIN_REPO]), "the enterprise twin of the set-up repository");
}

export async function setPermissions(state, wanted) {
  const { world, repo, session } = state;
  const changed = KEYS.filter((name) => state.current[name] !== wanted[name]);
  for (const key of changed) {
    const asked = await world.calmerAsync(["config", "set", "--scope", "repo", `permissions.${key}`, wanted[key]], { cwd: repo.dir, extra: session.env });
    ok(await world.calmerAsync(["config", "set", "--apply", previewId(asked)], { cwd: repo.dir, extra: session.env }), `config set permissions.${key} ${wanted[key]}`);
    state.current[key] = wanted[key];
  }
  if (changed.length > 0) await mirrorTwin(state);
}

function setPull(state, variant) {
  if (state.variant === variant) return;
  state.world.gh.update((fake) => {
    fake.scopePulls = variant === null ? {} : { [SLUG]: { [ANY_NUMBER]: PULLS[variant](fake.viewer.login) } };
  });
  state.variant = variant;
}

function seedBodies(state, names) {
  mkdirSync(join(state.tree, "y"), { recursive: true });
  for (const dir of [state.tree, state.repo.dir, state.other.dir]) {
    for (const name of names) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), QUERY);
    }
  }
}

export function mapCall(state, call, repoDir) {
  return call
    .replace(/\{id(?::([a-z-]+))?\}/g, (_, kind) => state.ids[kind ?? "pr-round"])
    .replaceAll(ORACLE.script, state.world.product.calmer)
    .replaceAll(ORACLE.tree, state.tree)
    .replaceAll(ORACLE.repo, repoDir === "repo" ? state.repo.dir : state.other.dir)
    .replaceAll(ORACLE.node, state.node)
    .replaceAll(ORACLE.gh, state.gh)
    .replace(/\brepos\/o\/r\b/g, `repos/${SLUG}`)
    .replace(ORACLE_REPO_FLAG, (_, flag) => `${flag}${SLUG}`)
    .replace(ORACLE_GIT_CONFIG, (_, lead) => `${lead}${state.gitConfig}`)
    .replace(ACCOUNT_ROOT, `$1${state.world.account}`);
}

const outcome = (row, call, actual, via) => ({ row, call, actual, via, mismatch: mismatchOf(row, actual) });
const suspect = (row, answer) => slow(answer) || (row.expect.decision === "allow" && answer.decision !== "allow");

async function judgeWired(state, client, args) {
  return LAUNCHER_OF[client] === "omp" ? judgeOmp(state.world, { ...args, hasUI: client === "omp" }) : judgeLaunched(state.world, client, args);
}

async function wiredAnswers(state, client, { rows, commands, cwd, width }) {
  const found = new Array(rows.length);
  let pending = rows.map((_, index) => index);
  for (let attempt = 1; attempt <= WIRED_ATTEMPTS && pending.length > 0; attempt += 1) {
    const judged = await judgeWired(state, client, { commands: pending.map((index) => commands[index]), cwd, width });
    pending.forEach((index, at) => (found[index] = { ...judged[at], attempts: attempt }));
    pending = pending.filter((index) => suspect(rows[index], found[index]));
  }
  return found;
}

async function runGroup(state, client, group, { sample, width }) {
  if (group.world.permissions !== null) await setPermissions(state, group.world.permissions);
  setPull(state, group.world.pull);
  const cwd = { leased: state.tree, main: state.repo.dir, unset: state.other.dir }[group.world.cwd];
  const commands = group.rows.map((row) => mapCall(state, row.call, group.world.repoDir));
  const hooked = await judgeInProcess(state.world, client, { commands, cwd, width });
  const results = group.rows.map((row, index) => outcome(row, commands[index], { ...hooked[index], attempts: 1 }, "hook"));
  const picked = group.rows.map((row, index) => index).filter((index) => sample.has(group.rows[index]));
  const wired = await wiredAnswers(state, client, { rows: picked.map((index) => group.rows[index]), commands: picked.map((index) => commands[index]), cwd, width });
  picked.forEach((index, at) => results.push(outcome(group.rows[index], commands[index], wired[at], "launcher")));
  return results;
}

export async function runClient(state, client, rows, { sample, width }) {
  seedBodies(state, bodyFilesOf(rows));
  const results = [];
  for (const group of groupsOf(rows)) results.push(...(await runGroup(state, client, group, { sample, width })));
  return results;
}
