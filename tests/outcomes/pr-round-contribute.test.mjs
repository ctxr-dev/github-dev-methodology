import assert from "node:assert/strict";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { CLEAN, LEAK, RECORD, SECRET_REPO, contributionWorld } from "./lib/contribution-world.mjs";
import { PULL } from "./lib/round-world.mjs";

const STOP = "Thread T1: The text holds the name of one of your repositories. Take it out, then try again.";
const reply = (thread, line) => ({ thread, kind: "fixed", line });
const preview = (world, ...lines) => run([String(PULL), "--replies", world.repliesFile(lines.map((line, index) => reply("T" + (index + 1), line)))], world.ctx);
const apply = (world, id, overrides = {}) => run([String(PULL), "--apply", id], { ...world.ctx, ...overrides });
const previews = (world) => (existsSync(join(world.home, "previews")) ? readdirSync(join(world.home, "previews")) : []);

test("C217: a reply that holds a private name stops the round when a record names the pull request, and nothing is stored or sent", async (t) => {
  const world = contributionWorld(t);
  const found = await preview(world, LEAK);
  assert.equal(found.exit, 1);
  assert.deepEqual(found.lines, [STOP]);
  assert.deepEqual(found.errors, [{ message: STOP }]);
  assert.equal(JSON.stringify(found).includes(SECRET_REPO), false);
  assert.deepEqual(previews(world), []);
  assert.deepEqual(world.sends(), []);
  const clean = await preview(world, CLEAN);
  assert.equal(clean.exit, 0, clean.lines.join("\n"));
});

test("C217: only the reply that holds the name is named, with its thread", async (t) => {
  const world = contributionWorld(t);
  const found = await preview(world, CLEAN, LEAK);
  assert.deepEqual(found.lines, [STOP.replace("T1", "T2")]);
});

test("C217: with no record that names the pull request, no check runs", async (t) => {
  const none = await preview(contributionWorld(t, { records: [] }), LEAK);
  assert.equal(none.exit, 0, none.lines.join("\n"));
  const another = await preview(contributionWorld(t, { records: [{ ...RECORD, pull: PULL + 1 }] }), LEAK);
  assert.equal(another.exit, 0);
  const unopened = await preview(contributionWorld(t, { records: [{ ...RECORD, pull: null, state: "started" }] }), LEAK);
  assert.equal(unopened.exit, 0);
});

test("C217: a pull request with the same number in a repository that is not the upstream is not checked", async (t) => {
  const own = await preview(contributionWorld(t, { origin: "https://github.com/o/r.git", slug: "o/r" }), LEAK);
  assert.equal(own.exit, 0, own.lines.join("\n"));
});

test("C217: apply checks again before the question and sends nothing when a record has named the pull request since the preview", async (t) => {
  const world = contributionWorld(t, { records: [] });
  const shown = await preview(world, LEAK);
  assert.equal(shown.exit, 0);
  world.addRecord(RECORD);
  let asked = 0;
  const alone = { isTerminal: true, exec: { ...world.ctx.exec, clientAncestor: () => null }, prompt: async () => (asked += 1, "y") };
  const found = await apply(world, shown.data.previewId, alone);
  assert.equal(found.exit, 1);
  assert.deepEqual(found.lines, [STOP]);
  assert.equal(asked, 0);
  assert.deepEqual(world.output, []);
  assert.deepEqual(world.sends(), []);
});

test("C217: a settings file that cannot be read stops the round and never lets a reply pass", async (t) => {
  const world = contributionWorld(t);
  writeFileSync(join(world.home, "repos", "github.com", "acme-org", SECRET_REPO, "config.json"), "{ not json");
  const found = await preview(world, CLEAN);
  assert.equal(found.exit, 1);
  assert.deepEqual(found.lines, ["calmer: a settings file in your Calmer home cannot be read, so the private-strings check cannot run: run calmer doctor"]);
  assert.deepEqual(previews(world), []);
});

test("C217: the login of the contributor is public, so a reply may name it even when the settings list it", async (t) => {
  const settings = { "review.reviewers": { me: { kind: "human", who: "patricia-pat" } } };
  const line = "Moved the check that patricia-pat asked about";
  const named = await preview(contributionWorld(t, { settings }), line);
  assert.equal(named.exit, 0, named.lines.join("\n"));
  const other = await preview(contributionWorld(t, { settings, records: [{ ...RECORD, login: "someone-else" }] }), line);
  assert.equal(other.exit, 1);
  assert.match(other.lines[0], /a login from your Calmer settings/);
});
