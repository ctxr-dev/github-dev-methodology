import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/contribute.mjs";
import { UPSTREAM_URL, cloneDir, readRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { git as plainGit } from "../worktrees/lib/env.mjs";
import { commandContext, linesOf } from "./helpers/command-context.mjs";
import { sendWorld } from "./helpers/send-world.mjs";

const PUBLIC_FOLDERS = ["clones", "contrib", "repos", "leases", "worktrees"];

function upstreamClone(world) {
  const path = join(world.base, "own-clone-of-the-project");
  plainGit(world.base, "clone", "-q", world.bare, path);
  plainGit(path, "remote", "set-url", "origin", UPSTREAM_URL);
  return path;
}

test("L1: start --clone refuses a clone whose origin is not the upstream and writes nothing", async (t) => {
  const world = sendWorld(t);
  const result = await run(["start", "--clone", world.repo], commandContext(world));
  assert.equal(result.exit, EXIT.error, linesOf(result));
  assert.match(linesOf(result), /is not ctxr-dev\/calmer/);
  for (const name of PUBLIC_FOLDERS) assert.equal(existsSync(join(world.home, name)), false, name);
  assert.deepEqual(world.upstream.writes(), []);
});

test("L1: start --clone takes an existing clone of the upstream and makes the worktree from it, with no managed clone", async (t) => {
  const world = sendWorld(t);
  const own = upstreamClone(world);
  const result = await run(["start", "--clone", own], commandContext(world));
  assert.equal(result.exit, EXIT.ok, linesOf(result));
  const record = readRecord({ home: world.home, id: "FIX-1" });
  assert.equal(record.clone, own);
  assert.equal(existsSync(record.worktree), true);
  assert.equal(existsSync(cloneDir(world.home)), false);
});

test("L1: --clone-path is not a flag of start, so it is a usage failure that writes nothing", async (t) => {
  const world = sendWorld(t);
  const result = await run(["start", "--clone-path", upstreamClone(world)], commandContext(world));
  assert.equal(result.exit, EXIT.usage, linesOf(result));
  for (const name of PUBLIC_FOLDERS) assert.equal(existsSync(join(world.home, name)), false, name);
});
