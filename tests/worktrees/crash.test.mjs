import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { repairKey } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repair.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish, SESSION_B } from "./lib/env.mjs";

class Crash extends Error {}

const MUTATING = (args) => (args[0] === "worktree" && ["add", "lock", "unlock", "remove"].includes(args[1])) || (args[0] === "branch" && ["-D", "-d"].includes(args[1])) || args[0] === "update-ref";
const treeOf = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);
const headOf = (env, key) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, key)).head;
const registered = (env, path) => sh(env.repo, "worktree", "list", "--porcelain").split("\n").some((line) => line.startsWith("worktree ") && line.endsWith(path));
const locked = (env) => /locked calmer key=/.test(sh(env.repo, "worktree", "list", "--porcelain"));
const branchExists = (env, name) => sh(env.repo, "branch", "--list", name) !== "";

function crashKit(env, session, at) {
  const base = env.kit(session);
  const state = { steps: 0, crashed: false };
  const step = () => {
    state.steps += 1;
    if (state.steps === at) {
      state.crashed = true;
      throw new Crash("killed");
    }
  };
  const run = (cwd, args, options) => {
    const result = base.git.run(cwd, args, options);
    if (MUTATING(args)) step();
    return result;
  };
  const git = { run, text: (cwd, args) => { const result = run(cwd, args); return result.status === 0 ? result.stdout.trim() : null; }, ok: (cwd, args) => run(cwd, args).status === 0 };
  const chains = { ...base.chains, append: async (dir, args) => { const result = await base.chains.append(dir, args); step(); return result; } };
  return { kit: { ...base, git, chains, creator: () => ({ pid: 2147483000, start: "gone" }) }, state };
}

async function sweep(t, { prepare, operate, verify, limit = 14 }) {
  let crashes = 0;
  for (let at = 1; at <= limit; at += 1) {
    const env = makeEnv(t);
    const context = await prepare(env);
    const { kit, state } = crashKit(env, context.session, at);
    try {
      await operate(kit, context);
    } catch (error) {
      if (!(error instanceof Crash)) throw error;
    }
    if (!state.crashed) return crashes;
    crashes += 1;
    const repaired = await repairKey(env.kit(), context.key);
    await verify(env, context, repaired, at);
  }
  throw new Error("the operation never finished within the sweep limit");
}

const states = (env, key) => headOf(env, key)?.state ?? null;

test("a kill at any step of work leaves a held lease or an untracked worktree that adopt can take", async (t) => {
  const crashes = await sweep(t, {
    prepare: async () => ({ key: "ABC-1", session: undefined }),
    operate: (kit, context) => work(kit, { key: context.key, branch: "feat/ABC-1-x" }),
    verify: async (env, context, repaired, at) => {
      const path = treeOf(env, "feat-ABC-1-x");
      assert.ok([null, "held"].includes(states(env, context.key)), `step ${at}: ${states(env, context.key)}`);
      if (states(env, context.key) === "held") {
        assert.equal(registered(env, path), true, `step ${at}`);
        return;
      }
      if (registered(env, path)) {
        assert.ok(repaired.untracked.some((item) => item.endsWith("feat-ABC-1-x")), `step ${at}`);
        const taken = await adopt(env.kit(), { key: context.key, confirm: true });
        assert.equal(taken.exit, 0, `step ${at}: ${taken.lines.join(" | ")}`);
        assert.equal(states(env, context.key), "held");
      } else {
        const again = await work(env.kit(), { key: context.key, branch: "feat/ABC-1-x" });
        assert.ok([0, 1].includes(again.exit), `step ${at}: ${again.lines.join(" | ")}`);
      }
    },
  });
  assert.ok(crashes >= 3);
});

test("a kill at any step of release leaves the lease held or released and nothing in between", async (t) => {
  const crashes = await sweep(t, {
    prepare: async (env) => {
      await work(env.kit(), { key: "ABC-2", branch: "b2" });
      return { key: "ABC-2" };
    },
    operate: (kit, context) => release(kit, { key: context.key }),
    verify: async (env, context, repaired, at) => {
      assert.ok(["held", "released"].includes(states(env, context.key)), `step ${at}`);
      assert.equal(registered(env, treeOf(env, "b2")), true);
      const taken = await adopt(env.kit(SESSION_B), { key: context.key, confirm: true });
      assert.equal(taken.exit, 0, `step ${at}: ${taken.lines.join(" | ")}`);
    },
  });
  assert.ok(crashes >= 2);
});

test("a kill at any step of adopt leaves the old holder or the new holder, never a mix", async (t) => {
  const crashes = await sweep(t, {
    prepare: async (env) => {
      await work(env.kit(SESSION_B), { key: "ABC-3", branch: "b3" });
      return { key: "ABC-3" };
    },
    operate: (kit, context) => adopt(kit, { key: context.key, confirm: true }),
    verify: async (env, context, repaired, at) => {
      const head = headOf(env, context.key);
      assert.equal(head.state, "held", `step ${at}`);
      assert.ok(["sess-A", "sess-B"].includes(head.session_id), `step ${at}`);
      assert.equal(head.session_id === "sess-A" ? head.client : "omp", head.session_id === "sess-A" ? "claude" : "omp");
      assert.equal(locked(env), true);
    },
  });
  assert.ok(crashes >= 1);
});

async function mergedBranch(env, key, branch) {
  assert.equal((await work(env.kit(), { key, branch })).exit, 0);
  const path = treeOf(env, branch);
  writeFileSync(join(path, `${branch}.txt`), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${key}`);
  sh(env.repo, "merge", "--squash", branch);
  sh(env.repo, "commit", "-q", "-m", `squash ${key}`);
  publish(env.repo);
  return { path, tip: sh(env.repo, "rev-parse", branch) };
}

test("a kill at any step of prune ends held with its lock, or released with the branch pinned", async (t) => {
  const crashes = await sweep(t, {
    prepare: async (env) => {
      const made = await mergedBranch(env, "ABC-4", "p4");
      const preview = await previewCleanup(env.kit(), { only: null });
      return { key: "ABC-4", id: preview.data.previewId, ...made };
    },
    operate: (kit, context) => applyCleanup(kit, { id: context.id }),
    verify: async (env, context, repaired, at) => {
      const state = states(env, context.key);
      assert.ok(["held", "released"].includes(state), `step ${at}: ${state}`);
      if (state === "held") {
        assert.equal(registered(env, context.path), true, `step ${at}`);
        assert.equal(locked(env), true, `step ${at}`);
        assert.equal(branchExists(env, "p4"), true);
        return;
      }
      assert.equal(existsSync(context.path), false, `step ${at}`);
      if (!branchExists(env, "p4")) assert.match(sh(env.repo, "for-each-ref", "--format=%(objectname)", "refs/calmer/pruned/p4"), new RegExp(context.tip));
    },
  });
  assert.ok(crashes >= 4);
});
