import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, explained, ok, previewId } from "./lib/cli.mjs";
import { createWorld } from "./lib/world.mjs";

const BUILT_IN_BRANCH = "[<type>/][<key>-]<title:max40>";
const TEMPLATE = { value: JSON.stringify({ mode: "template", template: BUILT_IN_BRANCH }), source: "org" };
const OWN_AT_ORG = { value: '{"mode":"own"}', source: "org" };
const OWN_AT_REPO_OVER_ORG_CARD = { value: JSON.stringify({ mode: "own", template: BUILT_IN_BRANCH }), source: "repo" };

function repoLayer(world, slug) {
  const file = join(world.home, "repos", "github.com", ...slug.split("/"), "config.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

function threeLayers(t) {
  const world = createWorld(t);
  const widgets = world.repo("acme/widgets");
  ok(world.calmer(["init", "--layer", "global", "--answers", answers(["Q3.4", "own"])], { cwd: widgets.dir }), "init global");
  ok(world.calmer(["init", "--layer", "org", "--answers", answers(["Q3.4", "calmer"])], { cwd: widgets.dir }), "init org");
  return { world, widgets };
}

test("an empty selection activates the repo and its effective value follows a later change of the org layer", (t) => {
  const { world, widgets } = threeLayers(t);
  assert.deepEqual(explained(world, "naming.branch", widgets.dir), TEMPLATE);
  assert.equal(repoLayer(world, "acme/widgets"), null);
  const empty = ok(world.calmer(["init", "--answers", answers()], { cwd: widgets.dir }), "init repo, empty selection");
  assert.match(empty.stdout, /Calmer is now on for this project/);
  assert.equal(repoLayer(world, "acme/widgets").active, true);
  assert.deepEqual(repoLayer(world, "acme/widgets").set, {});
  assert.deepEqual(explained(world, "naming.branch", widgets.dir), TEMPLATE);
  ok(world.calmer(["init", "--layer", "org", "--answers", answers(["Q3.4", "own"])], { cwd: widgets.dir }), "init org again");
  assert.deepEqual(explained(world, "naming.branch", widgets.dir), OWN_AT_ORG);
});

test("a repo override wins over the layers above and 'use the place above again' gives the value back", (t) => {
  const { world, widgets } = threeLayers(t);
  ok(world.calmer(["init", "--answers", answers(["Q3.4", "own"])], { cwd: widgets.dir }), "init repo override");
  assert.deepEqual(explained(world, "naming.branch", widgets.dir), OWN_AT_REPO_OVER_ORG_CARD);
  ok(world.calmer(["init", "--answers", answers(["Q3.4", "inherit"])], { cwd: widgets.dir }), "init repo, use the place above again");
  assert.equal(Object.hasOwn(repoLayer(world, "acme/widgets").set, "naming.branch"), false);
  assert.deepEqual(explained(world, "naming.branch", widgets.dir), TEMPLATE);
  const menu = ok(world.calmer(["init", "--menu"], { cwd: widgets.dir }), "init --menu");
  assert.match(menu.stdout, /Pull requests \(inherited from/);
});

test("a write above a repo previews the repos it changes and the repos that override it, and applies only after the apply call", (t) => {
  const { world, widgets } = threeLayers(t);
  const gadgets = world.repo("acme/gadgets");
  ok(world.calmer(["init", "--answers", answers()], { cwd: widgets.dir }), "init widgets");
  ok(world.calmer(["init", "--answers", answers()], { cwd: gadgets.dir }), "init gadgets");
  ok(world.calmer(["config", "set", "--scope", "repo", "size.mode", "off"], { cwd: gadgets.dir }), "gadgets override");
  const preview = world.calmer(["config", "set", "--scope", "org", "size.mode", "block"], { cwd: widgets.dir });
  assert.equal(preview.status, 4, preview.stdout + preview.stderr);
  assert.match(preview.stdout, /changes the value in: github\.com\/acme\/widgets/);
  assert.match(preview.stdout, /unaffected, because their value does not change: github\.com\/acme\/gadgets/);
  assert.equal(explained(world, "size.mode", widgets.dir).source, "default");
  ok(world.calmer(["config", "set", "--apply", previewId(preview)], { cwd: widgets.dir }), "apply the preview");
  assert.deepEqual(explained(world, "size.mode", widgets.dir), { value: '"block"', source: "org" });
  assert.deepEqual(explained(world, "size.mode", gadgets.dir), { value: '"off"', source: "repo" });
});
