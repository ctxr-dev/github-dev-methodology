import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { answers, ok, previewId } from "./cli.mjs";
import { mismatchOf, runOmp, runWrapped } from "./launchers.mjs";
import { ASK_ALL, KEYS, LAUNCHER_OF, groupsOf } from "./matrix-rows.mjs";
import { SESSIONS, worktreeOf } from "./worktree-kit.mjs";
import { createWorld } from "./world.mjs";

const SWITCH_OFF = fileURLToPath(new URL("./switch-off.mjs", import.meta.url));
const ORACLE_SCRIPT = "/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs";
const ORACLE_REPO = "/h/work/repo";
const ORACLE_NODE = "/opt/node/bin/node";
const ORACLE_GH = "/opt/homebrew/bin/gh";
const ACCOUNT_ROOT = /(^|[\s='"(])\/h(?=\/|[\s'")]|$)/g;

const SESSION_IDS = Object.freeze({ claude: "lock-claude", codex: "lock-codex", omp: "lock-omp" });
const sessionOf = (launcher) => ({ id: SESSION_IDS[launcher], env: SESSIONS[launcher](SESSION_IDS[launcher]) });

export function openMatrixWorld(t, launcher) {
  const world = createWorld(t, { slugs: ["acme/widgets", "acme/other"], handlers: ["e2e-scope"] });
  const repo = world.repo("acme/widgets");
  const other = world.repo("acme/other");
  const session = sessionOf(launcher);
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "flow"])], { cwd: repo.dir }), "init with the flow profile");
  const tree = worktreeOf(ok(world.calmer(["work", "LOCK-1", "--branch", "feat/x"], { cwd: repo.dir, extra: session.env }), "work"));
  ok(world.run(process.execPath, [SWITCH_OFF, world.product.scripts, world.home]), "the secret checks off");
  const recorded = JSON.parse(readFileSync(join(world.home, "state", "tool-paths"), "utf8"));
  const node = readFileSync(join(world.home, "state", "node-path"), "utf8").trim();
  return { world, repo, other, tree, session, node, gh: recorded.gh, current: { ...ASK_ALL }, variant: null };
}

function setPermissions(state, wanted) {
  const { world, repo, session } = state;
  for (const key of KEYS.filter((name) => state.current[name] !== wanted[name])) {
    const asked = world.calmer(["config", "set", "--scope", "repo", `permissions.${key}`, wanted[key]], { cwd: repo.dir, extra: session.env });
    ok(world.calmer(["config", "set", "--apply", previewId(asked)], { cwd: repo.dir, extra: session.env }), `config set permissions.${key} ${wanted[key]}`);
    state.current[key] = wanted[key];
  }
}

function setPull(state, variant) {
  if (state.variant === variant) return;
  state.world.gh.update((fake) => {
    fake.e2eScope = { variant };
  });
  state.variant = variant;
}

const cwdOf = (state, kind) => ({ leased: state.tree, main: state.repo.dir, unset: state.other.dir })[kind];

function mapCall(state, call) {
  return call
    .replaceAll(ORACLE_SCRIPT, state.world.product.calmer)
    .replaceAll(ORACLE_REPO, state.other.dir)
    .replaceAll(ORACLE_NODE, state.node)
    .replaceAll(ORACLE_GH, state.gh)
    .replace(ACCOUNT_ROOT, `$1${state.world.account}`);
}

async function runGroup(state, client, group, width) {
  if (group.world.permissions !== null) setPermissions(state, group.world.permissions);
  setPull(state, group.world.pull);
  const cwd = cwdOf(state, group.world.cwd);
  const calls = group.rows.map((row, at) => ({ id: String(at), command: mapCall(state, row.call) }));
  const launcher = LAUNCHER_OF[client];
  const answered = launcher === "omp" ? await runOmp(state.world, calls, { cwd, session: state.session, hasUI: client === "omp", width }) : await runWrapped(state.world, launcher, calls, { cwd, session: state.session, width });
  return group.rows.map((row, at) => ({ row, call: calls[at].command, actual: answered[at], mismatch: mismatchOf(row, answered[at]) }));
}

export async function runClients(t, launcher, matrix, { width }) {
  const state = openMatrixWorld(t, launcher);
  const results = [];
  for (const client of Object.keys(LAUNCHER_OF).filter((name) => LAUNCHER_OF[name] === launcher)) {
    const rows = matrix.rows.filter((row) => row.client === client);
    for (const group of groupsOf(rows)) results.push(...(await runGroup(state, client, group, width)));
  }
  return results;
}

export function summaryOf(results) {
  const parts = {};
  for (const { row, mismatch } of results) {
    const key = `${row.client} ${row.part}`;
    parts[key] ??= { rows: 0, differ: 0 };
    parts[key].rows += 1;
    if (mismatch !== null) parts[key].differ += 1;
  }
  return parts;
}
