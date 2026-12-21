import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { STALE_EXIT, staleMessage } from "../../plugins/calmer/skills/calmer/scripts/core/leases/chain.mjs";
import { newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { processStart, stateRecord } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/kit.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, SESSION_B } from "./lib/env.mjs";

const KEY = "ABC-1";
const BRANCH = "feat/abc-1";
const OWN = { "naming.branch": { mode: "own" }, "worktrees.copy_list": [] };
const chainOf = (env) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, KEY));
const statesOf = (env) => chainOf(env).records.map((record) => record.state);
const isAdd = (args) => args[0] === "worktree" && args[1] === "add";

function overlapKit(env, { trigger, second }) {
  const base = env.kit();
  const outcome = { second: null };
  const append = async (dir, args) => {
    if (trigger === "before-held" && args.record.state === "held") outcome.second ??= await second();
    const written = await base.chains.append(dir, args);
    if (trigger === "after-creating" && args.record.state === "creating") outcome.second ??= await second();
    return written;
  };
  return { kit: { ...base, chains: { ...base.chains, append } }, outcome };
}

function racedKit(env, { config, race }) {
  const base = env.kit(undefined, config === undefined ? {} : { config: (key) => config[key] });
  const run = (cwd, args, options) => {
    if (isAdd(args)) race(args);
    return base.git.run(cwd, args, options);
  };
  return { ...base, git: { ...base.git, run } };
}

for (const trigger of ["after-creating", "before-held"]) {
  test(`a second work of the same session ${trigger} of the first one is refused and writes nothing`, async (t) => {
    const env = makeEnv(t);
    const { kit, outcome } = overlapKit(env, { trigger, second: () => work(env.kit(), { key: KEY, branch: BRANCH }) });
    const first = await work(kit, { key: KEY, branch: BRANCH });
    assert.equal(first.exit, 0, first.lines.join("\n"));
    assert.equal(outcome.second.exit, STALE_EXIT, outcome.second.lines.join("\n"));
    assert.deepEqual(outcome.second.lines, [staleMessage(KEY)]);
    assert.deepEqual(statesOf(env), ["creating", "held"]);
    assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-1/);
  });
}

test("a second work of another session during the creation still asks for an adopt", async (t) => {
  const env = makeEnv(t);
  const { kit, outcome } = overlapKit(env, { trigger: "after-creating", second: () => work(env.kit(SESSION_B), { key: KEY, branch: BRANCH }) });
  assert.equal((await work(kit, { key: KEY, branch: BRANCH })).exit, 0);
  assert.equal(outcome.second.exit, 4);
  assert.match(outcome.second.lines[0], /^ABC-1 is held by claude session sess-A at .*: run calmer adopt ABC-1 to take it over$/);
  assert.deepEqual(statesOf(env), ["creating", "held"]);
});

test("a work of the same session while its prune is running is refused and writes nothing", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: KEY, branch: BRANCH })).exit, 0);
  const kit = env.kit();
  const dir = kit.chains.dirOf(kit.repository.identity, KEY);
  const head = kit.chains.read(dir).head;
  const pruner = { pid: process.pid, start: processStart(env.exec, process.pid) };
  await kit.chains.append(dir, { head, record: newRecord(stateRecord(kit, head, { state: "pruning", creator: pruner })) });
  const again = await work(env.kit(), { key: KEY, branch: BRANCH });
  assert.equal(again.exit, STALE_EXIT, again.lines.join("\n"));
  assert.deepEqual(again.lines, [staleMessage(KEY)]);
  assert.deepEqual(statesOf(env), ["creating", "held", "pruning"]);
});

test("a refused git worktree add reports the fatal line of git and not its progress line", async (t) => {
  const env = makeEnv(t);
  const result = await work(racedKit(env, { race: () => sh(env.repo, "branch", BRANCH) }), { key: KEY, branch: BRANCH });
  assert.equal(result.exit, 1);
  assert.equal(result.lines.length, 1);
  assert.match(result.lines[0], /^fatal: .*feat\/abc-1/);
  assert.doesNotMatch(result.lines[0], /Preparing worktree/);
  assert.deepEqual(statesOf(env), ["creating", "released"]);
});

test("a refused git worktree add of a keyless own-rules work reports the fatal line of git too", async (t) => {
  const env = makeEnv(t);
  const kit = racedKit(env, { config: OWN, race: (args) => {
    const path = args.at(-2);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "occupied.txt"), "x\n");
  } });
  const result = await work(kit, { key: null });
  assert.equal(result.exit, 1);
  assert.equal(result.lines.length, 1);
  assert.match(result.lines[0], /^fatal: '.*' already exists$/);
  assert.doesNotMatch(result.lines[0], /Preparing worktree/);
});
