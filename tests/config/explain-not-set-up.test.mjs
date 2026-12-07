import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { resolveState } from "../../plugins/calmer/skills/calmer/scripts/clients/state.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { GLOBAL_STAMP, ORG_STAMP, REPO_STAMP, globalFile, layerDoc, orgFile, repoFile, world, write } from "./lib/world.mjs";

const LOCKS = ["commit", "push", "pr", "merge", "auto_merge"];
const stateOf = (ctx) => resolveState({ home: ctx.home, cwd: ctx.cwd, ports: { identity: ctx.identity, atomic: ctx.atomic, exec: ctx.exec } });
const explained = async (ctx, lock) => (await run(["explain", `permissions.${lock}`], ctx)).data;

function plant(ctx, { global = {}, org = {}, repo = null }) {
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, global));
  write(orgFile(ctx.home), layerDoc(ORG_STAMP, org));
  if (repo !== null) write(repoFile(ctx.home), layerDoc(REPO_STAMP, repo.set ?? {}, { active: repo.active }));
}

test("explain of a lock in a repository that is not set up reads the entries the hook enforces there", async (t) => {
  const ctx = world(t);
  plant(ctx, { global: { "permissions.merge": "scoped", "permissions.push": "never", "permissions.commit": "never" }, org: { "permissions.pr": "never", "permissions.auto_merge": "never" } });
  assert.deepEqual(await explained(ctx, "merge"), { key: "permissions.merge", value: "ask", source: "global", notSetUp: true });
  assert.deepEqual(await explained(ctx, "push"), { key: "permissions.push", value: "never", source: "global", notSetUp: true });
  assert.deepEqual(await explained(ctx, "pr"), { key: "permissions.pr", value: null, source: "none", notSetUp: true });
  assert.deepEqual(await explained(ctx, "auto_merge"), { key: "permissions.auto_merge", value: null, source: "none", notSetUp: true });
  assert.deepEqual(await explained(ctx, "commit"), { key: "permissions.commit", value: null, source: "none", notSetUp: true });
});

test("explain says in words that no lock reaches a repository that is not set up", async (t) => {
  const ctx = world(t);
  const result = await run(["explain", "permissions.pr"], ctx);
  assert.equal(result.exit, EXIT.ok);
  assert.match(result.lines[0], /^permissions\.pr: no lock, because this repository is not set up/);
});

test("explain of a lock agrees with the permissions the hook enforces, for every lock and layer mix", async (t) => {
  const mixes = [
    {},
    { global: { "permissions.merge": "scoped", "permissions.pr": "never" } },
    { org: { "permissions.push": "never" } },
    { global: { "permissions.push": "ask", "permissions.commit": "scoped" }, org: { "permissions.push": "never", "permissions.merge": "never" } },
    { global: { "permissions.auto_merge": "scoped" }, repo: { active: false, set: { "permissions.auto_merge": "never" } } },
  ];
  for (const mix of mixes) {
    const ctx = world(t);
    plant(ctx, mix);
    const enforced = stateOf(ctx).permissions;
    for (const lock of LOCKS) {
      const entry = await explained(ctx, lock);
      assert.equal(entry.value, enforced[lock] ?? null, `${lock} in ${JSON.stringify(mix)}`);
    }
  }
});

test("explain of a lock in a set-up repository still reads the defaults and every layer", async (t) => {
  const ctx = world(t);
  plant(ctx, { org: { "permissions.pr": "never" }, repo: { active: true, set: {} } });
  assert.deepEqual(await explained(ctx, "pr"), { key: "permissions.pr", value: "never", source: "org" });
  assert.deepEqual(await explained(ctx, "commit"), { key: "permissions.commit", value: "ask", source: "default" });
});
