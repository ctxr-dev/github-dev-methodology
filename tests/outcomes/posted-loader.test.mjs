import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/outcomes-attention.mjs";
import { FolderError } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { loadPostedData, loadPostedStyle, postedTemplate } from "../../plugins/calmer/skills/calmer/scripts/core/posted-text.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";
import { REPO_ROOT } from "./lib/world.mjs";

const POSTED_FOLDER = "plugins/calmer/skills/calmer/assets/posted";
const POSTED_CHECK = "outcomes-attention: the posted-text rule sets";
const SHIPPED = join(REPO_ROOT, POSTED_FOLDER);
const shipped = (name) => JSON.parse(readFileSync(join(SHIPPED, name), "utf8"));
const frozenAll = (value) => value === null || typeof value !== "object" || (Object.isFrozen(value) && Object.values(value).every(frozenAll));
const namesProblem = (problem) => (error) => error instanceof FolderError && error.problems.includes(problem);

function seeded(t, files = {}) {
  const dir = tmpDir(t, "posted-loader-");
  cpSync(SHIPPED, dir, { recursive: true });
  return writeFiles(dir, files);
}

function releaseRoot(t, files = {}) {
  const root = tmpDir(t, "posted-release-");
  cpSync(SHIPPED, join(root, POSTED_FOLDER), { recursive: true });
  return writeFiles(root, Object.fromEntries(Object.entries(files).map(([name, text]) => [`${POSTED_FOLDER}/${name}`, text])));
}

const postedCheck = (root) => checks.find((entry) => entry.name === POSTED_CHECK).run(root);

test("the shipped posted folder is loaded once and what it returns cannot be changed", () => {
  const data = loadPostedData();
  assert.equal(loadPostedData(), data);
  assert.equal(loadPostedStyle(), data.style);
  assert.equal(postedTemplate("reply.fixed"), data.templates.find((template) => template.id === "reply.fixed"));
  assert.deepEqual(data.templates.map((template) => [template.file, template.id]), [["reply.json", "reply.fixed"], ["reply.json", "reply.not_changed"]]);
  assert.deepEqual(data.style.rules, shipped("style.json").rules);
  assert.ok(frozenAll(data), "the loaded data must be frozen all the way down");
});

test("a template id that nothing defines is named", () => {
  assert.throws(() => postedTemplate("reply.nothing"), { name: "RangeError", message: "calmer: no posted template named reply.nothing" });
});

test("a template file that breaks its shape fails the load with the file and the member named", (t) => {
  const reply = shipped("reply.json");
  reply.templates[1].text = 5;
  const dir = seeded(t, { "reply.json": JSON.stringify(reply) });
  assert.throws(() => loadPostedData(dir), namesProblem("reply.json: templates[1].text must be a string"));
});

test("a style file that breaks its shape fails the load with the member named", (t) => {
  const style = shipped("style.json");
  style.rules.reply.maxLength = "420";
  style.rules.comment.link = "repo";
  const dir = seeded(t, { "style.json": JSON.stringify(style) });
  assert.throws(() => loadPostedData(dir), namesProblem("style.json: rules.reply.maxLength must be an integer"));
  assert.throws(() => loadPostedData(dir), namesProblem("style.json: rules.comment.link is not allowed"));
});

test("a template id that two files define fails the load and names both files", (t) => {
  const twin = { v: 1, templates: [{ id: "reply.fixed", rules: "reply", text: "Fixed: {line}" }] };
  const dir = seeded(t, { "twin.json": JSON.stringify(twin) });
  assert.throws(() => loadPostedData(dir), namesProblem('twin.json: templates[0].id "reply.fixed" is already defined in reply.json'));
});

test("a template that names a rule set the style does not define fails the load", (t) => {
  const extra = { v: 1, templates: [{ id: "extra.one", rules: "nothing", text: "Done: {line}" }] };
  const dir = seeded(t, { "extra.json": JSON.stringify(extra) });
  assert.throws(() => loadPostedData(dir), namesProblem('extra.json: templates[0].rules "nothing" is not a rule set of style.json'));
});

test("a folder without style.json fails the load", (t) => {
  const dir = seeded(t);
  rmSync(join(dir, "style.json"));
  assert.throws(() => loadPostedData(dir), namesProblem("style.json is missing"));
});

test("every json file of the folder is read, so a template file of its own is loaded", (t) => {
  const extra = { v: 1, templates: [{ id: "extra.one", rules: "comment", text: "Done: {line}", sample: { line: "Moved the check." } }] };
  const dir = seeded(t, { "extra.json": JSON.stringify(extra) });
  const { templates } = loadPostedData(dir);
  assert.deepEqual(templates.map((template) => [template.file, template.id]), [["extra.json", "extra.one"], ["reply.json", "reply.fixed"], ["reply.json", "reply.not_changed"]]);
});

test("a line file in the posted folder is refused with its file and line named", (t) => {
  const dir = seeded(t, { "extra.jsonl": `${JSON.stringify({ id: "extra.one", rules: "reply", text: "Done." })}\n${JSON.stringify({ id: "extra.two" })}\n` });
  assert.throws(() => loadPostedData(dir), (error) => error instanceof FolderError && error.problems.length === 2 && error.problems.every((problem, at) => problem.startsWith(`extra.jsonl:${at + 1}: `)));
});

test("the release check passes on the shipped posted folder", (t) => {
  assert.deepEqual(postedCheck(releaseRoot(t)), []);
});

test("the release check names a posted file that breaks its shape, under the folder", (t) => {
  const reply = shipped("reply.json");
  reply.templates[0].text = 5;
  assert.deepEqual(postedCheck(releaseRoot(t, { "reply.json": JSON.stringify(reply) })), [`${POSTED_FOLDER}: reply.json: templates[0].text must be a string`]);
});

test("the release check names a rule set that the product needs and the style lacks", (t) => {
  const style = shipped("style.json");
  delete style.rules.contribution;
  assert.deepEqual(postedCheck(releaseRoot(t, { "style.json": JSON.stringify(style) })), ["the posted-text rule set contribution is missing"]);
});

test("the release check names a posted folder without a style file", (t) => {
  const root = releaseRoot(t);
  rmSync(join(root, POSTED_FOLDER, "style.json"));
  assert.deepEqual(postedCheck(root), [`${POSTED_FOLDER}: style.json is missing`]);
});
