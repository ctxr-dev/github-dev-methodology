import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { NO_PS_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/init/records.mjs";
import { NOT_FROM_CLIENT } from "../../plugins/calmer/skills/calmer/scripts/core/init/home.mjs";
import { readSentinel, toolPathsFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { calmer } from "./lib/dispatch.mjs";
import { world } from "./lib/flow.mjs";
import { put } from "./lib/world.mjs";

test("calmer init --menu --json runs through the dispatcher against a temporary home", async (t) => {
  const w = world(t);
  const { exit, out } = await calmer(w, ["init", "--menu", "--json"]);
  assert.equal(exit, 0);
  const envelope = JSON.parse(out);
  assert.deepEqual([envelope.proto, envelope.ok], [1, true]);
  const listed = envelope.data.categories.map((category) => category.id);
  for (const id of ["work-split", "pull-requests", "work-copies"]) assert.ok(listed.includes(id), id);
  assert.equal(envelope.data.pages[0][0].id, "keep");
});

test("calmer init --answers and --categories run through the dispatcher and write into the temporary home", async (t) => {
  const w = world(t);
  const asked = JSON.parse((await calmer(w, ["init", "--categories", "pull-requests", "--questions", "--json"])).out);
  assert.equal(asked.data.questions[0].options[0].id, "inherit");
  assert.equal((await calmer(w, ["init", "--answers", w.answer(["Q3.4", "own"])])).exit, 0);
  assert.equal(w.layer("global").set["naming.branch"].mode, "own");
  const bad = await calmer(w, ["init", "--answers", w.answer(["Q3.4", "Follow my own rules"]), "--json"]);
  assert.equal(bad.exit, 2);
  assert.equal(JSON.parse(bad.out).ok, false);
});

test("copy item 77: init refuses to write the home file from inside a client or a pipe, and writes nothing", async (t) => {
  for (const extra of [{ ancestor: { name: "claude" }, isTerminal: true }, { ancestor: null, isTerminal: false }]) {
    const w = world(t, { sentinel: false });
    const { exit, out } = await calmer(w, ["init", "--menu"], extra);
    assert.equal(exit, 4);
    assert.ok(out.includes(NOT_FROM_CLIENT));
    assert.equal(readSentinel(w.account).state, "missing");
    assert.equal(existsSync(w.home), false);
  }
});

test("a terminal on a machine with no ps gets the install line and no record", async (t) => {
  const w = world(t, { sentinel: false });
  const extra = { isTerminal: true, ancestor: null, env: { PATH: join(w.account, "empty") }, recordOptions: { candidates: [], roots: [], probe: () => null } };
  const { exit, out } = await calmer(w, ["init", "--menu"], extra);
  assert.equal(exit, 0);
  assert.ok(out.includes(NO_PS_LINE));
  assert.equal(w.atomic.readKind("tool-paths", toolPathsFile(w.home)).status, "missing");
});

test("from a terminal the first run writes the home file and records ps, git, gh and node", async (t) => {
  const w = world(t, { sentinel: false });
  const bin = join(w.account, "bin");
  mkdirSync(bin);
  for (const name of ["ps", "git", "gh"]) {
    writeFileSync(join(bin, name), "#!/bin/sh\nexit 0\n");
    chmodSync(join(bin, name), 0o755);
  }
  const extra = { isTerminal: true, ancestor: null, env: { PATH: bin }, recordOptions: { candidates: [join(bin, "ps")], roots: [], probe: () => null } };
  const { exit, out } = await calmer(w, ["init", "--menu"], extra);
  assert.equal(exit, 0);
  assert.match(out, new RegExp(`Calmer keeps its settings in ${w.home}`));
  assert.deepEqual(readSentinel(w.account), { state: "ok", path: join(w.account, ".calmer.configured"), home: w.home });
  const record = w.atomic.readKind("tool-paths", toolPathsFile(w.home));
  assert.equal(record.status, "ok");
  assert.deepEqual(["ps", "git", "gh"].map((name) => record.value[name]), ["ps", "git", "gh"].map((name) => join(bin, name)));
  assert.equal(w.atomic.readKind("node-path", join(w.home, "state", "node-path")).status, "ok");
});

test("calmer init asks who decides when a rule file of the user covers a topic, and writes the answer", async (t) => {
  const w = world(t);
  put(join(w.account, ".claude", "CLAUDE.md"), "Branch names use type/KEY-slug.\n");
  const asked = JSON.parse((await calmer(w, ["init", "--categories", "pull-requests", "--questions", "--json"])).out);
  assert.equal(asked.data.questions[0].id, "overlap.branch-names");
  assert.deepEqual(asked.data.questions.find((item) => item.id === "Q3.4").when, { question: "overlap.branch-names", options: ["calmer"] });
  assert.equal((await calmer(w, ["init", "--answers", w.answer(["overlap.branch-names", "yours"])])).exit, 0);
  assert.deepEqual(w.layer("global").set["naming.branch"], { mode: "own" });
  const refused = await calmer(w, ["init", "--answers", w.answer(["overlap.branch-names", "Your rule decides (Calmer stays quiet)"]), "--json"]);
  assert.equal(refused.exit, 2);
  assert.equal(JSON.parse(refused.out).ok, false);
});
