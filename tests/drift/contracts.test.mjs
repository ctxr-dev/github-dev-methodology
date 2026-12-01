import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { adapter as claude } from "../../plugins/calmer/skills/calmer/scripts/clients/claude/adapter.mjs";
import { adapter as codex } from "../../plugins/calmer/skills/calmer/scripts/clients/codex/adapter.mjs";
import { adapter as omp } from "../../plugins/calmer/skills/calmer/scripts/clients/omp/adapter.mjs";
import { CLIENT_FACTS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { CLIENT_SURFACES, SURFACES, loadRows, loadSignatures, userTexts, validateRows } from "../../plugins/calmer/skills/calmer/scripts/core/drift/contracts.mjs";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { row } from "./lib/rows.mjs";

const DIR = join(SKILL_DIR, "assets/contracts");
const rows = loadRows(DIR);
const byId = (id) => rows.find((found) => found.id === id);
const adapters = { claude, codex, omp };
const problems = (list) => validateRows(list, { root: REPO_ROOT });
const sample = (extra = {}) => row({ run: ["gh", "--version"], files: [], expect: { exit: 0 }, ...extra });

test("every shipped row passes the row check, files included", () => {
  assert.deepEqual(problems(rows), []);
});

test("the table covers git, gh, the three clients and the pattern data, and nothing else", () => {
  assert.deepEqual([...new Set(rows.map((found) => found.surface))].sort(), ["claude", "codex", "gh", "git", "omp", "secrets"]);
  assert.ok(rows.every((found) => SURFACES.includes(found.surface)));
  const programs = new Set(rows.filter((found) => found.kind === "exec").map((found) => found.run[0]));
  assert.deepEqual([...programs].sort(), ["claude", "codex", "gh", "git", "omp"]);
});

test("no row names a tracker tool", () => {
  assert.ok(!rows.some((found) => /jira|linear|asana|trello/i.test(JSON.stringify(found))));
});

test("the signatures file holds the 15 verified texts", () => {
  assert.equal(loadSignatures(DIR).length, 15);
});

test("a client floor is a version row with a lock and equals the floor of its adapter", () => {
  for (const [name, adapter] of Object.entries(adapters)) {
    const found = byId(`${name}.version`);
    assert.equal(found.lock, true, name);
    assert.equal(found.client, name);
    assert.equal(found.expect.version.min, adapter.floors.minimum, name);
  }
});

test("a deny-form row has no lock and tests up to the version the client facts name", () => {
  for (const name of CLIENT_SURFACES) {
    const found = byId(`${name}.deny-form`);
    assert.equal(found.lock, false, name);
    assert.equal(found.expect.version.max, CLIENT_FACTS[name].testedUpTo, name);
    assert.equal(found.expect.version.min, undefined, name);
  }
});

test("the lifecycle and nested-client rows are lock rows for every client", () => {
  for (const name of CLIENT_SURFACES) {
    assert.equal(byId(`${name}.lifecycle-commands`).lock, true, name);
    assert.equal(byId(`${name}.nested-flags`).lock, true, name);
  }
  assert.deepEqual(byId("claude.lifecycle-commands").run, ["claude", "plugin", "--help"]);
  assert.deepEqual(byId("omp.lifecycle-commands").run, ["omp", "plugin", "--help"]);
  assert.deepEqual(byId("codex.lifecycle-commands").run, ["codex", "plugin", "--help"]);
});

test("the payload rows carry the same cwd facts as the client facts", () => {
  for (const name of CLIENT_SURFACES) {
    const found = byId(`${name}.hook-payload`);
    assert.equal(found.facts.shellKeepsCwd, CLIENT_FACTS[name].shellKeepsCwd, name);
    assert.equal(found.facts.payloadCwdFollows, CLIENT_FACTS[name].payloadCwdFollows, name);
    assert.equal(found.tier, "runtime");
  }
});

test("the pattern data row is a data row without a lock", () => {
  const found = byId("secrets.pattern-data");
  assert.deepEqual([found.kind, found.lock, found.run], ["data", false, undefined]);
});

test("a command that writes, reads a token, or is not on the list is refused by the row check", () => {
  for (const run of [["gh", "pr", "merge", "5"], ["gh", "auth", "token"], ["gh", "auth", "status"], ["git", "push"], ["gh", "stack", "--help"], ["rm", "-rf", "/"]]) {
    assert.deepEqual(problems([sample({ run })]), ["gh.api-options: command is not on the read-only list"], run.join(" "));
  }
});

test("a row without plain text, a changelog link or a real file is named", () => {
  assert.deepEqual(problems([sample({ plain: {} })]), ["gh.api-options: plain-language text missing"]);
  assert.deepEqual(problems([sample({ changelog: "see later" })]), ["gh.api-options: changelog link missing"]);
  assert.deepEqual(problems([sample({ files: ["scripts/nope.mjs"] })]), ["gh.api-options: file scripts/nope.mjs does not exist"]);
});

test("duplicate ids, unknown values and a lock that is not true or false are named", () => {
  assert.deepEqual(problems([sample(), sample()]), ["gh.api-options: duplicate id"]);
  assert.ok(problems([sample({ surface: "jira" })]).some((text) => text.includes("unknown surface")));
  assert.ok(problems([sample({ kind: "shell" })]).some((text) => text.includes("unknown kind")));
  assert.ok(problems([sample({ tier: "weekly" })]).some((text) => text.includes("unknown tier")));
  assert.ok(problems([sample({ lock: "yes" })]).some((text) => text.includes("lock must be")));
  assert.ok(problems([sample({ id: "Bad Id" })]).some((text) => text.includes("the id must look like")));
});

test("a kind must carry exactly its own form", () => {
  assert.ok(problems([sample({ rest: { path: "versions" } })]).some((text) => text.includes("must not carry rest")));
  assert.ok(problems([sample({ kind: "rest", run: undefined })]).some((text) => text.includes("needs the field rest")));
  assert.ok(problems([sample({ kind: "events", run: undefined, events: {} })]).some((text) => text.includes("names its client")));
  assert.ok(problems([sample({ kind: "schema", run: undefined, schema: {} })]).some((text) => text.includes("names what it reads")));
  assert.ok(problems([sample({ kind: "data", run: undefined, data: {} })]).some((text) => text.includes("names its source")));
  assert.ok(problems([sample({ kind: "rest", run: undefined, rest: { path: "graphql" } })]).some((text) => text.includes("not a plain read")));
});

test("a client row names its client and a version pattern has exactly one capture", () => {
  assert.ok(problems([sample({ id: "claude.x", surface: "claude" })]).some((text) => text.includes("names its client")));
  assert.ok(problems([sample({ expect: { version: { parse: "v \\d+" } } })]).some((text) => text.includes("needs one capture")));
  assert.ok(problems([sample({ expect: { version: { parse: "(\\d+)\\.(\\d+)" } } })]).some((text) => text.includes("needs one capture")));
  assert.ok(problems([sample({ expect: { version: { parse: "(" } } })]).some((text) => text.includes("not a pattern")));
  assert.deepEqual(problems([sample({ expect: { version: { parse: "v (\\d+)" } } })]), []);
});

test("every user-visible row text is a sentence that names no internal word", () => {
  const banned = /\b(?:probe|contract|surface|payload|hook|schema|mutation|introspection|signature|drift|json|graphql|sha|stderr|exit code)s?\b/i;
  for (const text of userTexts(rows)) {
    assert.match(text, /^[A-Z].*[.]$/, text);
    assert.ok(!banned.test(text), text);
  }
});
