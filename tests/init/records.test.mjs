import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MISSING_RECORD_LINE, NO_PS_LINE, PS_CANDIDATES, findOnPath, firstRecordPs, isRunnable, recordTools } from "../../plugins/calmer/skills/calmer/scripts/core/init/records.mjs";
import { atomicFor, link, put, tmpDir } from "./lib/world.mjs";

const STUB = "#!/bin/sh\nexit 0\n";

function setup(t) {
  const base = tmpDir(t, "init-records-");
  const home = join(base, "home");
  const bin = (name, tools = ["git", "gh", "ps"]) => Object.fromEntries(tools.map((tool) => [tool, put(join(base, name, tool), STUB, 0o755)]));
  return { base, home, bin, atomic: atomicFor(), toolPaths: join(home, "state", "tool-paths"), nodePath: join(home, "state", "node-path") };
}

const record = (world, extra) => recordTools({ home: world.home, atomic: world.atomic, roots: [], probe: () => null, ...extra });

test("the first record takes the first executable of the two fixed paths, never a stub that PATH finds first", async (t) => {
  const world = setup(t);
  const fixed = world.bin("fixed", ["ps"]);
  const stub = world.bin("user-bin", ["ps"]);
  const found = firstRecordPs({ candidates: [join(world.base, "absent/ps"), fixed.ps], pathValue: join(world.base, "user-bin"), roots: [] });
  assert.deepEqual(found, { path: realpathSync(fixed.ps), fromPath: false });
  assert.notEqual(found.path, realpathSync(stub.ps));
});

test("the ps of the hardened PATH is taken only when neither fixed path exists and is marked as from the path", async (t) => {
  const world = setup(t);
  const stub = world.bin("user-bin", ["ps"]);
  const found = firstRecordPs({ candidates: [join(world.base, "a/ps"), join(world.base, "b/ps")], pathValue: join(world.base, "user-bin"), roots: [] });
  assert.deepEqual(found, { path: realpathSync(stub.ps), fromPath: true });
  assert.equal(firstRecordPs({ candidates: [], pathValue: "", roots: [] }), null);
});

test("a PATH folder below a root and a relative PATH entry are never searched", async (t) => {
  const world = setup(t);
  world.bin("user-bin", ["git"]);
  assert.equal(findOnPath("git", join(world.base, "user-bin"), [world.base]), null);
  assert.equal(findOnPath("git", "user-bin", []), null);
});

test("mutant M149: a stub ps on PATH is never recorded while a fixed ps exists", async (t) => {
  const world = setup(t);
  const fixed = world.bin("fixed", ["ps"]);
  const tools = world.bin("tools", ["git", "gh"]);
  const stub = world.bin("user-bin", ["ps"]);
  const pathValue = [join(world.base, "user-bin"), join(world.base, "tools")].join(":");
  const result = await record(world, { env: { PATH: pathValue }, candidates: [fixed.ps] });
  assert.deepEqual(result.wrote.sort(), ["git", "gh", "node", "ps"].sort());
  const saved = JSON.parse(readFileSync(world.toolPaths, "utf8"));
  assert.equal(saved.ps, realpathSync(fixed.ps));
  assert.notEqual(saved.ps, realpathSync(stub.ps));
  assert.deepEqual([saved.git, saved.gh, saved.v], [realpathSync(tools.git), realpathSync(tools.gh), 2]);
  const mutant = setup(t);
  await record(mutant, { env: { PATH: pathValue }, candidates: [] });
  assert.equal(JSON.parse(readFileSync(mutant.toolPaths, "utf8")).ps, realpathSync(stub.ps));
});

test("a symlinked ps is recorded by its realpath and the node record holds the real node", async (t) => {
  const world = setup(t);
  const real = world.bin("real", ["ps"]);
  const pointer = link(real.ps, join(world.base, "links", "ps"));
  await record(world, { env: { PATH: "" }, candidates: [pointer] });
  assert.equal(JSON.parse(readFileSync(world.toolPaths, "utf8")).ps, realpathSync(real.ps));
  assert.equal(readFileSync(world.nodePath, "utf8"), `${realpathSync(process.execPath)}\n`);
});

test("under a client, or when the ancestry cannot be read, nothing is written and the line of copy item 60 is returned", async (t) => {
  for (const verdict of ["claude", "codex", "omp", "unknown"]) {
    const world = setup(t);
    const fixed = world.bin("fixed", ["ps"]);
    const result = await record(world, { env: { PATH: "" }, candidates: [fixed.ps], probe: () => verdict });
    assert.equal(result.status, "under-client");
    assert.deepEqual(result.lines, [MISSING_RECORD_LINE]);
    assert.equal(existsSync(world.toolPaths) || existsSync(world.nodePath), false);
  }
});

test("a machine with no ps gets the install line and no record", async (t) => {
  const world = setup(t);
  const result = await record(world, { env: { PATH: "" }, candidates: [] });
  assert.equal(result.status, "no-ps");
  assert.deepEqual(result.lines, [NO_PS_LINE]);
  assert.equal(existsSync(world.toolPaths), false);
});

test("an existing entry is never replaced, a missing key is added and a file with no version stamp is kept", async (t) => {
  const world = setup(t);
  const fixed = world.bin("fixed", ["ps"]);
  const tools = world.bin("tools", ["git", "gh"]);
  put(world.toolPaths, JSON.stringify({ git: "/custom/git" }));
  await record(world, { env: { PATH: join(world.base, "tools") }, candidates: [fixed.ps] });
  const saved = JSON.parse(readFileSync(world.toolPaths, "utf8"));
  assert.deepEqual([saved.git, saved.gh, saved.ps, saved.v], ["/custom/git", realpathSync(tools.gh), realpathSync(fixed.ps), 2]);
});

test("a second run changes nothing and the probe is not run when there is nothing to write", async (t) => {
  const world = setup(t);
  const fixed = world.bin("fixed", ["ps"]);
  const tools = world.bin("tools", ["git", "gh"]);
  const options = { env: { PATH: join(world.base, "tools") }, candidates: [fixed.ps] };
  await record(world, options);
  const before = readFileSync(world.toolPaths, "utf8");
  let probed = 0;
  const again = await record(world, { ...options, probe: () => { probed += 1; return "claude"; } });
  assert.deepEqual([again.status, again.wrote, probed], ["kept", [], 0]);
  assert.equal(readFileSync(world.toolPaths, "utf8"), before);
  assert.ok(tools.git);
});

test("the two fixed paths of ps are /bin/ps first and /usr/bin/ps second", () => {
  assert.deepEqual([...PS_CANDIDATES], ["/bin/ps", "/usr/bin/ps"]);
});

test("a file without the execute bit and a folder are never a runnable ps", (t) => {
  const world = setup(t);
  const plain = put(join(world.base, "plain", "ps"), STUB, 0o644);
  const folder = join(world.base, "folder", "ps");
  mkdirSync(folder, { recursive: true });
  assert.deepEqual([isRunnable(plain), isRunnable(folder)], [false, false]);
  assert.equal(firstRecordPs({ candidates: [plain, folder], pathValue: "", roots: [] }), null);
});

test("a ps that only the hardened PATH holds is reported as from the path, and a fixed ps is not", async (t) => {
  const onPath = setup(t);
  onPath.bin("user-bin", ["ps"]);
  const found = await record(onPath, { env: { PATH: join(onPath.base, "user-bin") }, candidates: [] });
  assert.equal(found.psFromPath, true);
  const fixedWorld = setup(t);
  const fixed = fixedWorld.bin("fixed", ["ps"]);
  const kept = await record(fixedWorld, { env: { PATH: "" }, candidates: [fixed.ps] });
  assert.equal(kept.psFromPath, false);
});
