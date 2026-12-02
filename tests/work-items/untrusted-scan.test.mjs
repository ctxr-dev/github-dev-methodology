import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPTS_DIR } from "../seams/lib/tmp.mjs";
import { describeUse, forgeTextUses, scriptSources, staleEntries, unlistedUses } from "./lib/forge-text-scan.mjs";

const ALLOWED = Object.freeze([
  { file: "core/acceptance/readiness.mjs", expression: "section.title", reason: "the heading of a section of the body is joined into the text the readiness rules test and is never printed" },
  { file: "core/context/pack.mjs", expression: "scenario.title", reason: "the scenario line becomes an item of the context pack, which wrapForge prints inside the untrusted block" },
  { file: "core/context/pack.mjs", expression: "parent.title", reason: "the ancestor line becomes an item of the context pack, which wrapForge prints inside the untrusted block" },
  { file: "core/contribute/send.mjs", expression: "facts.title", reason: "the title is rendered by Calmer from the local drift report for the user to confirm, it is not read from GitHub" },
  { file: "core/contribute/send.mjs", expression: "facts.body", reason: "the body is rendered by Calmer from the local drift report for the user to confirm, it is not read from GitHub" },
  { file: "core/init/menu.mjs", expression: "entry.title", reason: "the title is a category name from the packaged registry, not text from GitHub" },
  { file: "commands/iterations.mjs", expression: "item.title", reason: "the printed iterations are the ones Calmer adds, titled Iteration N by iteration-plan.mjs; the same expression in keyOf is only compared" },
]);

const usesIn = (source) => forgeTextUses(new Map([["core/x.mjs", source]])).map((use) => use.expression);

test("no command or core module prints a title or a body from GitHub outside an untrusted block", () => {
  const uses = forgeTextUses(scriptSources(SCRIPTS_DIR));
  assert.ok(uses.length > 0, "the scan found no title or body interpolation at all, so it checks nothing");
  assert.deepEqual(unlistedUses(uses, ALLOWED).map(describeUse), []);
});

test("every allowed use still exists, so the allow list cannot go stale", () => {
  const uses = forgeTextUses(scriptSources(SCRIPTS_DIR));
  assert.deepEqual(staleEntries(uses, ALLOWED).map((entry) => `${entry.file} ${entry.expression}`), []);
});

test("every allowed use names its file, its expression and why it is not forge text", () => {
  for (const entry of ALLOWED) {
    assert.match(entry.file, /^(?:commands|core)\/.+\.mjs$/);
    assert.match(entry.expression, /\.(?:title|body)$/);
    assert.ok(entry.reason.length >= 40, `${entry.file} ${entry.expression} has no reason`);
  }
});

test("the scan finds a title or a body in a template, behind an optional chain or a fallback, and in a fill slot", () => {
  assert.deepEqual(usesIn("const a = `hit: ${hit.title} ${hit.url}`;"), ["hit.title"]);
  assert.deepEqual(usesIn("const a = `${row?.title}`;"), ["row?.title"]);
  assert.deepEqual(usesIn("const a = `x ${pull.comments.first.body ?? \"\"} y`;"), ["pull.comments.first.body"]);
  assert.deepEqual(usesIn("const a = `${a.title} and ${b.body}`;"), ["a.title", "b.body"]);
  assert.deepEqual(usesIn("const q = fill(copy.texts[\"X\"], { title: hit.title, state: hit.state });"), ["hit.title"]);
  assert.deepEqual(usesIn("const q = fill(text, { n: 1, body: found?.body });"), ["found?.body"]);
});

test("the scan ignores names that only look alike and slots outside a fill call", () => {
  assert.deepEqual(usesIn("const a = `${titles.pull} ${row.number} ${hit.titleCase} ${bodyOf(x)}`;"), []);
  assert.deepEqual(usesIn("const a = `${title} ${body}`;"), []);
  assert.deepEqual(usesIn("const facts = { title: preview.title, body: preview.body };"), []);
});

test("an entry that is not in the allow list is reported with its file and line", () => {
  const uses = forgeTextUses(new Map([["commands/x.mjs", "\nconst a = `${hit.title}`;\n"]]));
  assert.deepEqual(unlistedUses(uses, []).map(describeUse), ["commands/x.mjs:2 prints hit.title from GitHub outside an untrusted block"]);
  assert.deepEqual(unlistedUses(uses, [{ file: "commands/x.mjs", expression: "hit.title" }]), []);
  assert.equal(staleEntries([], [{ file: "commands/x.mjs", expression: "hit.title" }]).length, 1);
});
