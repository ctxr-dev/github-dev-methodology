import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { layerPath } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { LOCK_KEYS } from "../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";
import { initHarnessChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/init-harness.mjs";
import { lockLine } from "../../plugins/calmer/skills/calmer/scripts/core/init/lock-lines.mjs";
import { KEEP_IGNORED } from "../../plugins/calmer/skills/calmer/scripts/core/init/menu.mjs";
import { NOW, REPO, fullRegistry, world } from "./lib/flow.mjs";

const OTHER = { host: "github.com", owner: "acme", repo: "gadgets" };
const questionsOf = async (w, category, extra = []) => (await w.run(["--categories", category, "--questions", ...extra])).data.questions;
const firstOf = async (w, category, id) => (await questionsOf(w, category)).find((item) => item.id === id);

test("the default layer follows the folder", async (t) => {
  assert.equal((await world(t).run(["--menu"])).data.layer, "global");
  assert.equal((await world(t, { identity: REPO }).run(["--menu"])).data.layer, "repo");
  assert.equal((await world(t).run(["--layer", "repo"])).exit, 2);
});

test("an empty selection writes a layer with no overrides and activates a repository", async (t) => {
  const repo = world(t, { identity: REPO });
  const result = await repo.run(["--answers", repo.answer()]);
  assert.equal(result.exit, 0);
  assert.deepEqual(repo.layer("repo").set, {});
  assert.equal(repo.layer("repo").active, true);
  assert.match(result.lines.join("\n"), /Calmer is now on for this project/);
  const defaults = world(t);
  await defaults.run(["--answers", defaults.answer()]);
  assert.deepEqual(defaults.layer("global").set, {});
});

test("an empty selection keeps the overrides that exist", async (t) => {
  const w = world(t, { identity: REPO });
  await w.run(["--answers", w.answer(["Q3.4", "own"])]);
  await w.run(["--answers", w.answer()]);
  assert.equal(w.layer("repo").set["naming.branch"].mode, "own");
});

test("Keep everything as is alone ends the menu; beside categories it is ignored with one line", async (t) => {
  const w = world(t);
  assert.deepEqual((await w.run(["--categories", "keep", "--questions"])).data.questions, []);
  const beside = await w.run(["--categories", "keep,pull-requests", "--questions"]);
  assert.ok(beside.data.questions.length > 0);
  assert.deepEqual(beside.warnings, [KEEP_IGNORED]);
  assert.equal((await w.run(["--categories", "nonsense", "--questions"])).exit, 2);
});

test("the first option inherits: Calmer's default at first, the place above afterwards", async (t) => {
  const w = world(t, { identity: REPO });
  const first = await firstOf(w, "pull-requests", "Q3.4");
  assert.equal(first.options[0].id, "inherit");
  assert.equal(first.options[0].text, "Use Calmer's default: Calmer's pattern");
  await w.run(["--layer", "global", "--answers", w.answer(["Q3.4", "own"])]);
  assert.equal((await firstOf(w, "pull-requests", "Q3.4")).options[0].text, "Keep what your defaults use: Follow my own rules");
  await w.run(["--layer", "org", "--answers", w.answer(["Q3.4", "calmer"])]);
  assert.equal((await firstOf(w, "pull-requests", "Q3.4")).options[0].text, "Keep what acme uses: Calmer's pattern");
});

test("inherit again deletes the key from this layer and leaves the others", async (t) => {
  const w = world(t, { identity: REPO });
  await w.run(["--layer", "global", "--answers", w.answer(["Q3.4", "own"])]);
  await w.run(["--answers", w.answer(["Q3.4", "custom"], ["Q3.4.1", undefined, "feat/<title>"])]);
  assert.equal(w.layer("repo").set["naming.branch"].template, "feat/<title>");
  assert.equal((await firstOf(w, "pull-requests", "Q3.4")).overridden, true);
  await w.run(["--answers", w.answer(["Q3.4", "inherit"])]);
  assert.equal(Object.hasOwn(w.layer("repo").set, "naming.branch"), false);
  assert.equal(w.layer("global").set["naming.branch"].mode, "own");
});

test("an answer that holds display text is refused and nothing is written", async (t) => {
  const w = world(t, { identity: REPO });
  for (const wrong of ["Calmer's pattern", "Use Calmer's default: Calmer's pattern", "CALMER"]) {
    const refused = await w.run(["--answers", w.answer(["Q3.4", wrong])]);
    assert.equal(refused.exit, 2);
    assert.match(refused.lines.join("\n"), /not an option id/);
  }
  assert.equal((await w.run(["--answers", "not json"])).exit, 2);
  assert.equal((await w.run(["--answers", w.answer(["Q9.9", "x"])])).exit, 2);
  assert.equal(w.layer("repo"), undefined);
});

test("an override equal to the inherited value is kept when the place above changes", async (t) => {
  const w = world(t, { identity: REPO });
  await w.run(["--answers", w.answer(["Q3.4", "calmer"])]);
  const kept = w.layer("repo").set["naming.branch"];
  assert.ok(kept !== undefined);
  await w.run(["--layer", "global", "--answers", w.answer(["Q3.4", "own"])]);
  assert.deepEqual(w.layer("repo").set["naming.branch"], kept);
});

test("re-running shows what is overridden here; a category with no overrides left is listed and not pre-checked", async (t) => {
  const w = world(t, { identity: REPO });
  const category = async () => (await w.run(["--menu"])).data.categories.find((entry) => entry.id === "pull-requests");
  assert.deepEqual([(await category()).mark, (await category()).overridden], ["inherited from Calmer's defaults", false]);
  await w.run(["--answers", w.answer(["Q3.4", "own"])]);
  assert.deepEqual([(await category()).mark, (await category()).overridden], ["overridden here", true]);
  await w.run(["--answers", w.answer(["Q3.4", "inherit"])]);
  assert.deepEqual([(await category()).mark, (await category()).overridden], ["inherited from Calmer's defaults", false]);
});

test("a card previews the five keys, writes no file, and --apply writes exactly those five", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  const result = await w.run(["--answers", w.answer(["Q5.0", "balanced"])]);
  assert.equal(result.exit, 4);
  assert.deepEqual(result.data.preview.touches.map((touch) => touch.ref), LOCK_KEYS);
  assert.equal(w.layer("repo"), undefined);
  const applied = await w.run(["--apply", result.data.preview.id]);
  assert.equal(applied.exit, 0);
  const { set } = w.layer("repo");
  assert.deepEqual(LOCK_KEYS.map((key) => set[key]), ["scoped", "scoped", "ask", "ask", "ask"]);
  assert.deepEqual(Object.keys(set).sort(), [...LOCK_KEYS].sort());
  assert.equal((await w.run(["--apply", result.data.preview.id])).exit, 1);
});

test("the first option and Your own mix write no card; one lock answer after Your own mix is previewed alone", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  assert.equal((await w.run(["--answers", w.answer(["Q5.0", "inherit"])])).exit, 0);
  assert.deepEqual(w.layer("repo").set, {});
  const mix = await w.run(["--answers", w.answer(["Q5.0", "own-mix"], ["Q5.3", "never"])]);
  assert.equal(mix.exit, 4);
  assert.deepEqual(mix.data.preview.touches.map((touch) => touch.ref), ["permissions.merge"]);
  assert.equal((await w.run(["--answers", w.answer(["Q5.0", "careful"], ["Q5.1", "scoped"])])).exit, 2);
  assert.equal((await w.run(["--answers", w.answer(["Q5.3", "scoped"])])).exit, 2);
});

test("a stored preview is refused when unknown, expired or made for another repository", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry() });
  const preview = (await w.run(["--answers", w.answer(["Q5.0", "solo"])])).data.preview;
  assert.match((await w.run(["--apply", "0123456789abcdef"])).lines.join(""), /no preview/);
  assert.match((await w.run(["--apply", preview.id], { now: NOW + 31 * 60 * 1000 })).lines.join(""), /older than 30 minutes/);
  assert.match((await w.run(["--apply", preview.id], { identity: OTHER })).lines.join(""), /another repository/);
  assert.equal(w.layer("repo"), undefined);
});

test("decline in an activated repository prints a preview, writes no file and exits 4; --apply switches it off", async (t) => {
  const w = world(t, { identity: REPO });
  await w.run(["--answers", w.answer()]);
  const file = layerPath(w.home, "repo", REPO);
  const before = readFileSync(file, "utf8");
  const result = await w.run(["--decline"]);
  assert.equal(result.exit, 4);
  assert.deepEqual(result.data.preview.touches.map((touch) => touch.ref), ["active"]);
  assert.match(result.lines.join("\n"), /removes all your locks in this repo/i);
  assert.equal(readFileSync(file, "utf8"), before);
  assert.equal((await w.run(["--apply", result.data.preview.id])).exit, 0);
  assert.equal(w.layer("repo").active, false);
});

test("decline where Calmer is not set up writes active false at once; outside a repository it is a usage error", async (t) => {
  const w = world(t, { identity: REPO });
  assert.equal((await w.run(["--decline"])).exit, 0);
  assert.equal(w.layer("repo").active, false);
  assert.equal((await world(t).run(["--decline"])).exit, 2);
});

test("conditional answers follow the spec: no size follow-up without a limit, no review question with reviews off", async (t) => {
  const w = world(t, { identity: REPO, registry: fullRegistry(), extra: { facts: {} } });
  assert.equal((await w.run(["--answers", w.answer(["Q3.1", "off"], ["Q3.7", "yes"])])).exit, 2);
  assert.equal((await w.run(["--answers", w.answer(["Q3.1", "block"], ["Q3.7", "yes"])])).exit, 0);
  assert.equal((await w.run(["--answers", w.answer(["Q5.0", "own-mix"], ["Q5.7", "ask"])])).exit, 2);
  const github = world(t, { identity: REPO, registry: fullRegistry() });
  await github.run(["--layer", "global", "--answers", github.answer(["Q1.1", "pr-only"])]);
  assert.equal((await github.run(["--answers", github.answer(["Q4.2", "nobody"])])).exit, 2);
  assert.equal((await github.run(["--answers", github.answer(["Q4.1", "reviewers"], ["Q4.2", "nobody"])])).exit, 0);
});

test("typed follow-ups: a custom pattern, a second host and the copy list", async (t) => {
  const w = world(t, { identity: REPO });
  assert.equal((await w.run(["--answers", w.answer(["Q3.4", "custom"])])).exit, 2);
  await w.run(["--layer", "global", "--answers", w.answer(["Q1.5", "add"], ["Q1.5.1", undefined, "git.example.com"])]);
  assert.deepEqual(w.layer("global").set["provider.github.hosts"], ["github.com", "git.example.com"]);
  await w.run(["--answers", w.answer(["Q7.1", "own"], ["Q7.2", undefined, ".env, .nvmrc\nconfig/local.json"])]);
  assert.deepEqual(w.layer("repo").set["worktrees.copy_list"], [".env", ".nvmrc", "config/local.json"]);
  await w.run(["--answers", w.answer(["Q7.1", "nothing"])]);
  assert.deepEqual(w.layer("repo").set["worktrees.copy_list"], []);
});

test("the lock line lists the five answers after the card name, in capitals for anything but ask and never", async (t) => {
  const registry = fullRegistry();
  assert.equal(lockLine({ registry, layers: [] }), "What agents may do on their own: Careful team. Commit ask, push ask, pull request steps ask, merge ask, auto-merge ask.");
  const scoped = [{ scope: "global", set: { "permissions.merge": "scoped" } }];
  assert.match(lockLine({ registry, layers: scoped }), /Your own mix\. .*merge NARROW CASES ONLY/);
  const w = world(t, { registry });
  const levels = (layers) => initHarnessChecks({ account: w.account, home: w.home, atomic: w.atomic, registry, layers }).map((line) => [line.id, line.level]);
  assert.deepEqual(levels([]), [["init-locks", "ok"], ["init-home", "ok"], ["init-records", "warn"]]);
  assert.equal(levels(scoped)[0][1], "warn");
});
