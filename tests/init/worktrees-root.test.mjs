import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { establishWorktreesRoot } from "../../plugins/calmer/skills/calmer/scripts/core/init/worktrees-root.mjs";
import { WORKTREES_ROOT_KEY } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { world } from "./lib/flow.mjs";

const homeConfig = (w) => join(w.home, "config.json");

function asking(answer) {
  const asked = [];
  return { asked, askRoot: async (question) => (asked.push(question), answer) };
}

const step = (w, extra) => establishWorktreesRoot({ account: w.account, home: w.home, isTerminal: true, ancestor: null, atomic: w.atomic, registry: w.base.registry, ...extra });

test("D852: a terminal init that is given no answer records the real path of the visible default and asks once", async (t) => {
  const w = world(t);
  const { asked, askRoot } = asking("");
  const result = await step(w, { askRoot });
  const expected = join(w.account, "Calmer", "worktrees");
  assert.deepEqual([result.status, result.root], ["written", expected]);
  assert.equal(JSON.parse(readFileSync(homeConfig(w), "utf8")).set[WORKTREES_ROOT_KEY], expected);
  assert.equal(asked.length, 1);
  assert.ok(asked[0].includes(expected));
  assert.deepEqual(result.lines, [`Calmer keeps its working copies in ${expected}.`]);
});

test("D852: an answer is the root, an absolute path as typed and ~ meaning the account folder", async (t) => {
  const w = world(t);
  const typed = join(w.account, "Elsewhere", "wt");
  assert.equal((await step(w, asking(typed))).root, typed);
  assert.equal((await step(world(t), asking("~/Work/wt"))).root.endsWith("/Work/wt"), true);
});

test("D852: a root that is already recorded is kept and the question is not asked again", async (t) => {
  const w = world(t);
  writeFileSync(homeConfig(w), JSON.stringify({ v: 2, scope: "global", set: { [WORKTREES_ROOT_KEY]: "/Users/u/Calmer/worktrees" } }));
  const { asked, askRoot } = asking("/other");
  const result = await step(w, { askRoot });
  assert.deepEqual([result.status, result.root, result.lines, asked], ["kept", "/Users/u/Calmer/worktrees", [], []]);
});

test("D852: a relative answer is refused and nothing is written", async (t) => {
  const w = world(t);
  const result = await step(w, asking("relative/wt"));
  assert.equal(result.status, "refused");
  assert.equal(existsSync(homeConfig(w)), false);
});

test("D895: an answer that is the Calmer home, lies inside it or holds it is refused and nothing is written", async (t) => {
  const w = world(t);
  const refusal = `The folder for working copies must not overlap the Calmer home (${w.home}): choose a folder that is not inside it and does not hold it. Nothing was written.`;
  for (const answer of [w.home, join(w.home, "work"), dirname(w.home), "~", "~/.calmer/work"]) {
    const { asked, askRoot } = asking(answer);
    const result = await step(w, { askRoot });
    assert.deepEqual([result.status, result.root, result.lines, asked.length], ["refused", join(w.home, "worktrees"), [refusal], 1], answer);
    assert.equal(existsSync(homeConfig(w)), false, answer);
  }
});

test("D895: the legacy worktrees folder of the home and a folder beside the home are accepted answers", async (t) => {
  for (const folderOf of [(home) => join(home, "worktrees"), (home) => `${home}-work`]) {
    const w = world(t);
    const answer = folderOf(w.home);
    const result = await step(w, asking(answer));
    assert.deepEqual([result.status, result.root], ["written", answer], answer);
  }
});

test("D895: a default folder that holds a custom home is refused instead of recorded", async (t) => {
  const w = world(t);
  const custom = join(w.account, "Calmer", "worktrees", "home");
  const result = await step(w, { home: custom, ...asking("") });
  assert.equal(result.status, "refused");
  assert.equal(existsSync(join(custom, "config.json")), false);
});

test("D852: a home whose legacy worktrees folder already holds working copies keeps it, asks nothing and moves nothing", async (t) => {
  const w = world(t);
  const existing = join(w.home, "worktrees", "github.com", "acme", "widgets", "fix-1");
  mkdirSync(existing, { recursive: true });
  writeFileSync(join(existing, ".git"), "gitdir: /elsewhere\n");
  const { asked, askRoot } = asking("");
  const result = await step(w, { askRoot });
  assert.deepEqual([result.status, result.root, asked], ["legacy", join(w.home, "worktrees"), []]);
  assert.match(result.lines[0], /stay where they are/);
  assert.equal(existsSync(homeConfig(w)), false);
  assert.equal(existsSync(existing), true);
});

test("D852: an empty legacy worktrees folder does not keep the old root", async (t) => {
  const w = world(t);
  mkdirSync(join(w.home, "worktrees"), { recursive: true });
  assert.equal((await step(w, asking(""))).status, "written");
});

const legacyFolder = (w) => join(w.home, "worktrees");
const folderIn = (w, ...parts) => (mkdirSync(join(legacyFolder(w), ...parts), { recursive: true }), join(legacyFolder(w), ...parts));

test("D1047: a legacy folder with only empty folders left by removed worktrees is not work, so init asks", async (t) => {
  const w = world(t);
  folderIn(w, "github.com", "acme", "widgets");
  folderIn(w, "github.com", "acme", "gadgets");
  const { asked, askRoot } = asking("");
  const result = await step(w, { askRoot });
  assert.deepEqual([result.status, asked.length], ["written", 1]);
  assert.equal(existsSync(join(legacyFolder(w), "github.com", "acme", "widgets")), true);
});

test("D1047: operating system junk is not work, in the folder or deep in it", async (t) => {
  const junk = [[".DS_Store"], ["github.com", ".DS_Store"], ["github.com", "acme", "widgets", "._fix-1"], [".localized"], ["Thumbs.db"], ["desktop.ini"], [".directory"], [".Spotlight-V100", "Store-V2", "index"], [".Trashes", "501", "x"], [".fseventsd", "fseventsd-uuid"], [".TemporaryItems", "folders.501", "x"], [".AppleDouble", "y"]];
  for (const parts of junk) {
    const w = world(t);
    mkdirSync(dirname(join(folderIn(w), ...parts)), { recursive: true });
    writeFileSync(join(legacyFolder(w), ...parts), "x");
    const { asked, askRoot } = asking("");
    const result = await step(w, { askRoot });
    assert.deepEqual([result.status, asked.length], ["written", 1], parts.join("/"));
  }
});

test("D1047: any other file, a file deep in the folder or a link is work, and init keeps the legacy folder", async (t) => {
  const work = [["github.com", "acme", "widgets", "fix-1", ".git"], ["notes.txt"], ["github.com", "acme", "widgets", "fix-1", "src", "app.js"], [".DS_Store.keep"], [".gitkeep"]];
  for (const parts of work) {
    const w = world(t);
    mkdirSync(dirname(join(folderIn(w), ...parts)), { recursive: true });
    writeFileSync(join(legacyFolder(w), ...parts), "x");
    const { asked, askRoot } = asking("");
    const result = await step(w, { askRoot });
    assert.deepEqual([result.status, asked.length], ["legacy", 0], parts.join("/"));
  }
  const w = world(t);
  folderIn(w, "github.com");
  symlinkSync(join(w.account, "somewhere"), join(legacyFolder(w), "github.com", "link"));
  assert.equal((await step(w, asking(""))).status, "legacy");
});

test("D1047: a legacy folder that cannot be read is treated as work and is never asked about", async (t) => {
  const w = world(t);
  writeFileSync(legacyFolder(w), "not a folder");
  const { asked, askRoot } = asking("");
  const result = await step(w, { askRoot });
  assert.deepEqual([result.status, asked.length], ["legacy", 0]);
});

test("D1047: a folder inside the legacy folder that cannot be listed is treated as work", { skip: process.getuid?.() === 0 }, async (t) => {
  const w = world(t);
  const hidden = folderIn(w, "github.com", "locked");
  chmodSync(hidden, 0o000);
  const { asked, askRoot } = asking("");
  try {
    const result = await step(w, { askRoot });
    assert.deepEqual([result.status, asked.length], ["legacy", 0]);
  } finally {
    chmodSync(hidden, 0o755);
  }
});

test("D1047: calmer init in a terminal asks about the folder when the legacy folder holds only a .DS_Store and empty folders", async (t) => {
  const w = world(t);
  folderIn(w, "github.com", "acme", "widgets");
  writeFileSync(join(legacyFolder(w), ".DS_Store"), "x");
  const { asked, askRoot } = asking("");
  const result = await w.run(["--menu"], { ...TERMINAL(w), askRoot });
  assert.equal(asked.length, 1);
  assert.equal(w.layer("global").set[WORKTREES_ROOT_KEY], join(w.account, "Calmer", "worktrees"));
  assert.equal(result.lines.some((line) => line.includes("because some already live there")), false);
});

test("D852: under a client or with no terminal nothing is asked and nothing is written", async (t) => {
  for (const extra of [{ ancestor: "claude" }, { ancestor: "unknown" }, { isTerminal: false }]) {
    const w = world(t);
    const { asked, askRoot } = asking("");
    const result = await step(w, { askRoot, ...extra });
    assert.deepEqual([result.status, asked], ["skipped", []], JSON.stringify(extra));
    assert.equal(existsSync(homeConfig(w)), false);
  }
});

const TERMINAL = (w) => ({ isTerminal: true, ancestor: null, env: { PATH: join(w.account, "empty") }, recordOptions: { candidates: [], roots: [], probe: () => null } });

test("D852: calmer init in a terminal records the visible default in the home config once", async (t) => {
  const w = world(t);
  const { asked, askRoot } = asking("");
  const first = await w.run(["--menu"], { ...TERMINAL(w), askRoot });
  assert.equal(w.layer("global").set[WORKTREES_ROOT_KEY], join(w.account, "Calmer", "worktrees"));
  assert.ok(first.lines.includes(`Calmer keeps its working copies in ${join(w.account, "Calmer", "worktrees")}.`));
  await w.run(["--menu"], { ...TERMINAL(w), askRoot });
  assert.equal(asked.length, 1);
});

test("D852: calmer init under a client never records a root", async (t) => {
  const w = world(t);
  const { asked, askRoot } = asking("");
  await w.run(["--menu"], { isTerminal: true, ancestor: "claude", askRoot });
  assert.equal(w.layer("global"), undefined);
  assert.deepEqual(asked, []);
});
