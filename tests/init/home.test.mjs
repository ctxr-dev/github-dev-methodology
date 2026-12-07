import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { NOT_FROM_CLIENT, establishHome, homeQuestion, occupiedRefusal, raceRefusal, settingsRefusal } from "../../plugins/calmer/skills/calmer/scripts/core/init/home.mjs";
import { SENTINEL_NAME } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { world as initWorld } from "./lib/flow.mjs";
import { atomicFor, link, put, tmpDir } from "./lib/world.mjs";

const QUESTIONS = ["--categories", "pull-requests", "--questions"];

function setup(t) {
  const account = tmpDir(t, "init-account-");
  const asked = [];
  const ask = (answer) => async (question) => {
    asked.push(question);
    return answer;
  };
  return { account, asked, ask, atomic: atomicFor(), sentinel: join(account, SENTINEL_NAME) };
}

const run = (world, extra = {}) => establishHome({ account: world.account, env: {}, isTerminal: true, ancestor: null, atomic: world.atomic, ask: world.ask(true), ...extra });

test("a terminal init with no sentinel writes the real path of ~/.calmer and asks nothing", async (t) => {
  const world = setup(t);
  const result = await run(world);
  assert.equal(result.status, "written");
  assert.equal(readFileSync(world.sentinel, "utf8"), `${realpathSync(world.account)}/.calmer\n`);
  assert.deepEqual(world.asked, []);
});

test("init under a client or with no terminal refuses to write the sentinel", async (t) => {
  for (const extra of [{ ancestor: "claude" }, { ancestor: "unknown" }, { isTerminal: false }, { isTerminal: undefined }, { isTerminal: null }, { isTerminal: "yes" }]) {
    const world = setup(t);
    const result = await run(world, extra);
    assert.equal(result.status, "refused");
    assert.deepEqual(result.lines, [NOT_FROM_CLIENT]);
    assert.equal(existsSync(world.sentinel), false);
  }
});

test("a sentinel that appears while init decides is never overwritten", async (t) => {
  const world = setup(t);
  const raced = "/raced/home\n";
  const plant = (path) => put(path, raced);
  const racing = {
    ...world.atomic,
    createExclusive: (kind, path, bytes) => (plant(path), world.atomic.createExclusive(kind, path, bytes)),
    writeKind: async (kind, path, text) => (plant(path), world.atomic.writeKind(kind, path, text)),
  };
  const result = await run(world, { atomic: racing });
  assert.equal(result.status, "refused");
  assert.equal(result.home, null);
  assert.deepEqual(result.lines, [raceRefusal]);
  assert.equal(readFileSync(world.sentinel, "utf8"), raced);
});

test("a racing init that loses the sentinel stops with exit 4 and writes no settings", async (t) => {
  const flow = initWorld(t, { sentinel: false });
  const raced = `${flow.account}/elsewhere\n`;
  const atomic = { ...flow.atomic, createExclusive: (kind, path, bytes) => (put(path, raced), flow.atomic.createExclusive(kind, path, bytes)) };
  const result = await flow.run(QUESTIONS, { isTerminal: true, atomic });
  assert.equal(result.exit, 4);
  assert.deepEqual(result.lines, [raceRefusal]);
  assert.equal(readFileSync(join(flow.account, SENTINEL_NAME), "utf8"), raced);
  assert.equal(existsSync(join(flow.home, "config.json")), false);
});

test("a refused or declined home ends init with exit 4, the needs-the-user code", async (t) => {
  const planted = join(tmpDir(t, "init-planted-"), "home");
  put(join(planted, "config.json"), "{}");
  const refused = initWorld(t, { sentinel: false });
  const refusal = await refused.run(QUESTIONS, { isTerminal: true, env: { CALMER_HOME: planted } });
  assert.equal(refusal.exit, 4);
  assert.deepEqual(refusal.lines, [settingsRefusal(realpathSync(planted))]);
  const empty = join(tmpDir(t, "init-empty-"), "home");
  const declined = initWorld(t, { sentinel: false });
  const decline = await declined.run(QUESTIONS, { isTerminal: true, env: { CALMER_HOME: empty }, ask: async () => false });
  assert.equal(decline.exit, 4);
  assert.equal(existsSync(join(declined.account, SENTINEL_NAME)), false);
});

test("case C94: a planted CALMER_HOME that holds a config.json is refused and no sentinel is written", async (t) => {
  const world = setup(t);
  const planted = join(tmpDir(t, "init-planted-"), "home");
  put(join(planted, "config.json"), "{}");
  const result = await run(world, { env: { CALMER_HOME: planted } });
  assert.equal(result.status, "refused");
  assert.deepEqual(result.lines, [settingsRefusal(realpathSync(planted))]);
  assert.equal(existsSync(world.sentinel), false);
  assert.deepEqual(world.asked, []);
});

test("mutant: a judge that waves the planted folder through lets the planted home in", async (t) => {
  const world = setup(t);
  const planted = join(tmpDir(t, "init-planted-"), "home");
  put(join(planted, "config.json"), "{}");
  const mutant = await run(world, { env: { CALMER_HOME: planted }, judge: () => "ok" });
  assert.notEqual(mutant.status, "refused");
  assert.equal(existsSync(world.sentinel), true);
});

test("a folder that is not empty and holds no config.json is refused too", async (t) => {
  const world = setup(t);
  const folder = join(tmpDir(t, "init-occupied-"), "home");
  put(join(folder, "notes.txt"), "x");
  const result = await run(world, { env: { CALMER_HOME: folder } });
  assert.deepEqual(result.lines, [occupiedRefusal(realpathSync(folder))]);
  assert.equal(existsSync(world.sentinel), false);
});

test("a non-default empty or missing folder asks y/N and writes only after a y", async (t) => {
  for (const make of [(base) => base, (base) => { mkdirSync(base); return base; }]) {
    const yes = setup(t);
    const folder = make(join(tmpDir(t, "init-empty-"), "home"));
    const written = await run(yes, { env: { CALMER_HOME: folder } });
    assert.equal(written.status, "written");
    assert.deepEqual(yes.asked, [homeQuestion(realpathSync(join(folder, "..")) + "/home")]);
    assert.equal(readFileSync(yes.sentinel, "utf8"), `${realpathSync(join(folder, ".."))}/home\n`);
    const no = setup(t);
    const declined = await run(no, { env: { CALMER_HOME: folder }, ask: no.ask(false) });
    assert.equal(declined.status, "declined");
    assert.equal(existsSync(no.sentinel), false);
    const silent = setup(t);
    const absent = await run(silent, { env: { CALMER_HOME: folder }, ask: silent.ask(undefined) });
    assert.equal(absent.status, "declined");
    assert.equal(existsSync(silent.sentinel), false);
  }
});

test("the sentinel holds the realpath of a home that is reached through a symlink", async (t) => {
  const world = setup(t);
  const real = join(tmpDir(t, "init-real-"), "target");
  mkdirSync(real);
  const pointer = link(real, join(tmpDir(t, "init-pointer-"), "home"));
  await run(world, { env: { CALMER_HOME: pointer } });
  assert.equal(readFileSync(world.sentinel, "utf8"), `${realpathSync(real)}\n`);
});

test("naming ~/.calmer through CALMER_HOME asks nothing and a relative folder is refused", async (t) => {
  const world = setup(t);
  const result = await run(world, { env: { CALMER_HOME: join(world.account, ".calmer") } });
  assert.equal(result.status, "written");
  assert.deepEqual(world.asked, []);
  const other = setup(t);
  const relative = await run(other, { env: { CALMER_HOME: "home" } });
  assert.equal(relative.status, "refused");
  assert.equal(existsSync(other.sentinel), false);
});

test("an existing sentinel is kept and CALMER_HOME is ignored", async (t) => {
  const world = setup(t);
  put(world.sentinel, "/somewhere/home\n");
  const result = await run(world, { env: { CALMER_HOME: "/elsewhere" }, ancestor: "claude" });
  assert.deepEqual([result.status, result.home], ["kept", "/somewhere/home"]);
  assert.equal(readFileSync(world.sentinel, "utf8"), "/somewhere/home\n");
});

test("a configured 2 sentinel migrates to ~/.calmer only, whatever CALMER_HOME says", async (t) => {
  const world = setup(t);
  put(world.sentinel, "configured 2\n");
  const result = await run(world, { env: { CALMER_HOME: join(tmpDir(t, "init-other-"), "home") } });
  assert.equal(result.status, "migrated");
  assert.equal(readFileSync(world.sentinel, "utf8"), `${realpathSync(world.account)}/.calmer\n`);
  assert.deepEqual(world.asked, []);
});
