import assert from "node:assert/strict";
import { test } from "node:test";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";
import { optionsNamed } from "../../plugins/calmer/skills/calmer/scripts/core/authority/options.mjs";
import { calmerReadings, envOptionsInFront, everyGitReading, exportedVars, ghReadings, gitReadings, hasNamed, positionals, segmentsOf, valueOf, varsInFront, withDescendants } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-kit.mjs";

const gitUnit = (text) => {
  const { units } = unwrap(text);
  const unit = units.find((candidate) => gitReadings(candidate).length > 0);
  return { unit, context: { units } };
};

test("valueOf reads a word or passes a string", () => {
  const { units } = unwrap("git 'commit' -m x");
  assert.deepEqual(units[0].call.segments[0].words.map(valueOf), ["git", "commit", "-m", "x"]);
  assert.equal(valueOf("plain"), "plain");
});

test("interpreter text is carried with no call and so has no segments", () => {
  const { units } = unwrap("node -e 'x'");
  const texts = units.filter((unit) => unit.kind === "interpreter-text");
  assert.equal(texts.length, 1);
  assert.deepEqual(texts.flatMap(segmentsOf), []);
});

test("an unknown first word gives speculative readings and only a known verb is usable", () => {
  const known = unwrap("./g commit -m x").units[0];
  const unknown = unwrap("make test").units[0];
  assert.equal(everyGitReading(known).length, 1);
  assert.equal(gitReadings(known).length, 1);
  assert.equal(everyGitReading(unknown).length, 1);
  assert.equal(gitReadings(unknown).length, 0);
});

test("a speculative gh reading is usable only with a known path", () => {
  assert.equal(ghReadings(unwrap("./gh pr merge 5").units[0]).length, 1);
  assert.equal(ghReadings(unwrap("make probe").units[0]).length, 0);
  assert.equal(ghReadings(unwrap("gh pr merge 5").units[0]).length, 1);
});

test("calmer readings leave the speculative ones out unless asked", () => {
  assert.equal(calmerReadings(unwrap("make probe").units[0]).length, 0);
  assert.equal(calmerReadings(unwrap("make probe").units[0], { speculative: true }).length, 1);
  assert.equal(calmerReadings(unwrap("calmer probe").units[0]).length, 1);
});

test("options are found by their canonical name and an ambiguous prefix is found too, so the table does not depend on the git version", () => {
  const command = gitReadings(gitUnit("git commit --no-veri -m x").unit)[0].command;
  assert.equal(hasNamed(command, "no-verify"), true);
  assert.equal(optionsNamed(command.options, "message").length, 1);
  const ambiguous = gitReadings(gitUnit("git commit --no-ver -m x").unit)[0].command;
  assert.equal(ambiguous.options[0].ambiguous, true);
  assert.equal(hasNamed(ambiguous, "no-verify"), true);
  assert.equal(optionsNamed(ambiguous.options, "no-verify").length, 1);
  assert.equal(hasNamed(ambiguous, "allow-empty"), false);
});

test("variables in front of a wrapper reach the command that the wrapper runs", () => {
  const { unit, context } = gitUnit("HOME=/x env TZ=UTC git status");
  const segment = unit.call.segments[0];
  assert.deepEqual(varsInFront(unit, segment, context).map((variable) => variable.name).sort(), ["HOME", "TZ"]);
  assert.deepEqual(varsInFront(unit, segment, {}).map((variable) => variable.name), ["TZ"]);
});

test("env options are collected along the chain of wrappers", () => {
  const { unit, context } = gitUnit("env -u HOME nice git status");
  assert.deepEqual(envOptionsInFront(unit, context), ["-u"]);
  assert.deepEqual(envOptionsInFront(unit, {}), []);
  assert.deepEqual(envOptionsInFront(gitUnit("git status").unit, {}), []);
});

test("exported variables and positional words are read from the segment", () => {
  const { units } = unwrap("export HUSKY=0 LEFTHOOK=1");
  assert.deepEqual(exportedVars(units[0]).map((variable) => variable.name), ["HUSKY", "LEFTHOOK"]);
  const segment = unwrap("claude --debug plugin marketplace add x").units[0].call.segments[0];
  assert.deepEqual(positionals(segment), ["plugin", "marketplace", "add", "x"]);
});

test("a unit and every unit below it are one family, and a sibling or a missing list is not", () => {
  const { units } = unwrap("export HOME=$(mktemp -d); bash -c 'sh -c \"git status\"'");
  const [root] = units;
  assert.deepEqual(withDescendants(root, { units }).map((member) => member.id), units.map((member) => member.id));
  const child = units.find((unit) => unit.parent === root.id);
  assert.ok(withDescendants(child, { units }).every((member) => member.id !== root.id));
  assert.deepEqual(withDescendants(root, {}), [root]);
});
