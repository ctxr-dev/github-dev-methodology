import assert from "node:assert/strict";
import { test } from "node:test";
import { check, name } from "../tools/openspec/guards/disjoint.mjs";
import {
  makeTree, ownershipFiles, SEEDED_HANDOFF, SEEDED_OWNERSHIP, seededOwnershipFiles,
} from "./tree-fixtures.mjs";

const SKILL_MD = "plugins/calmer/skills/calmer/SKILL.md";
const SURFACE_GENERATOR = {
  "tests/tools/gen/surfaces.mjs": 'export const outputs = ["commands/a.md", "commands/b.md"];\n',
};

const findingsFor = (t, files) => check({ root: makeTree(t, files) });
const text = (findings) => findings.join("\n");

test("the guard is named disjoint", () => {
  assert.equal(name, "disjoint");
});

test("the seeded ownership tree passes with its handoff entry", async (t) => {
  assert.deepEqual(await findingsFor(t, seededOwnershipFiles()), []);
});

test("a later change that lists a path of w0-a, w0-c or w0-g fails, omp-install.mjs included", async (t) => {
  const paths = [
    "tests/tools/dev/omp-install.mjs", "tests/tools/dev", "tests/dev/omp-install.test.mjs",
    "tests/fixtures/live/api/x.json", "tests/fixtures/live/clients", "tests/fixtures/live",
    "tests/fixtures/live/exit-table.md", "tests/tools/fetch-schema.mjs", "tests/fixtures/live/git",
  ];
  for (const path of paths) {
    const findings = await findingsFor(t, seededOwnershipFiles({ later: { wave: 3, prefixes: [path] } }));
    assert.ok(findings.some((finding) => finding.includes("later lists ")), `${path}: ${text(findings)}`);
  }
});

test("a change that lists the whole dev folder instead of explicit files overlaps w0-c", async (t) => {
  const tooling = { ...SEEDED_OWNERSHIP["process-tooling"], prefixes: ["tests/tools/dev", "tests/tools/gate"] };
  const findings = await findingsFor(t, seededOwnershipFiles({ "process-tooling": tooling }));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /process-tooling lists "tests\/tools\/dev" and w0-c lists "tests\/tools\/dev\/omp-install\.mjs", which overlap at tests\/tools\/dev\/omp-install\.mjs/);
});

test("the same file and a prefix inside another prefix overlap, a shared string prefix does not", async (t) => {
  const pair = (a, b) => ownershipFiles({ alpha: { prefixes: [a] }, beta: { prefixes: [b] } });
  assert.equal((await findingsFor(t, pair("core/x.mjs", "core/x.mjs"))).length, 1);
  assert.equal((await findingsFor(t, pair("core", "core/x.mjs"))).length, 1);
  assert.equal((await findingsFor(t, pair("core/x.mjs", "core"))).length, 1);
  assert.deepEqual(await findingsFor(t, pair("core/out", "core/output.mjs")), []);
  assert.deepEqual(await findingsFor(t, pair("core/a", "core/b")), []);
});

test("one overlap of two changes is reported once however many prefix pairs meet", async (t) => {
  const files = ownershipFiles({ alpha: { prefixes: ["core", "core/x.mjs"] }, beta: { prefixes: ["core/x.mjs"] } });
  assert.equal((await findingsFor(t, files)).length, 1);
});

test("prefixes of one change may overlap each other", async (t) => {
  assert.deepEqual(await findingsFor(t, ownershipFiles({ alpha: { prefixes: ["core", "core/x.mjs"] } })), []);
});

test("without its handoff entry the seeded SKILL.md overlap fails", async (t) => {
  const findings = await findingsFor(t, seededOwnershipFiles({}, { handoff: [], ownerMerge: [] }));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^contribute-fix-back lists "plugins\/calmer\/skills\/calmer\/SKILL\.md" and skill-surfaces lists "plugins\/calmer\/skills\/calmer\/SKILL\.md", which overlap at plugins\/calmer\/skills\/calmer\/SKILL\.md, and no handoff names that path$/);
});

test("a handoff entry that names another path or other changes does not cover the overlap", async (t) => {
  const wrongPath = [{ ...SEEDED_HANDOFF[0], path: "plugins/calmer/skills/calmer/references" }];
  assert.equal((await findingsFor(t, seededOwnershipFiles({}, { handoff: wrongPath, ownerMerge: [] }))).length, 1);
  const wrongChanges = [{ path: SKILL_MD, from: "w0-a", to: "w0-c", after: "w0-a" }];
  assert.equal((await findingsFor(t, seededOwnershipFiles({}, { handoff: wrongChanges, ownerMerge: [] }))).length, 1);
});

test("a handoff whose to change does not need the after change fails", async (t) => {
  const contribute = { ...SEEDED_OWNERSHIP["contribute-fix-back"], needs: [] };
  const findings = await findingsFor(t, seededOwnershipFiles({ "contribute-fix-back": contribute }));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /handoff of plugins\/calmer\/skills\/calmer\/SKILL\.md from skill-surfaces to contribute-fix-back: contribute-fix-back does not need skill-surfaces/);
});

test("a handoff in the wrong direction fails because the new owner is not after the old one", async (t) => {
  const reversed = [{ path: SKILL_MD, from: "contribute-fix-back", to: "skill-surfaces", after: "contribute-fix-back" }];
  const findings = await findingsFor(t, seededOwnershipFiles({}, { handoff: reversed, ownerMerge: [] }));
  assert.match(text(findings), /skill-surfaces does not need contribute-fix-back/);
});

test("a handoff may reach the after change through other needs", async (t) => {
  const contribute = { ...SEEDED_OWNERSHIP["contribute-fix-back"], needs: ["middle"] };
  const middle = { wave: 3, needs: ["skill-surfaces"] };
  assert.deepEqual(await findingsFor(t, seededOwnershipFiles({ "contribute-fix-back": contribute, middle })), []);
});

test("a generator output listed as a prefix fails, a folder that holds outputs passes", async (t) => {
  const claim = await findingsFor(t, { ...SURFACE_GENERATOR, ...ownershipFiles({ alpha: { prefixes: ["commands/a.md"] } }) });
  assert.deepEqual(claim, ['alpha lists "commands/a.md", which is an output of tests/tools/gen/surfaces.mjs']);
  const folder = await findingsFor(t, { ...SURFACE_GENERATOR, ...ownershipFiles({ alpha: { prefixes: ["commands"] } }) });
  assert.deepEqual(folder, []);
});

test("an output claimed as a prefix fails on the seeded tree too", async (t) => {
  const files = { ...SURFACE_GENERATOR, ...seededOwnershipFiles({ later: { wave: 3, prefixes: ["commands/b.md"] } }) };
  assert.match(text(await findingsFor(t, files)), /later lists "commands\/b\.md", which is an output of tests\/tools\/gen\/surfaces\.mjs/);
});

test("a malformed ownership file or generator is a finding, not a crash", async (t) => {
  const files = { ...ownershipFiles({ alpha: {} }), "openspec/ownership/broken.json": "{nope" };
  assert.match(text(await findingsFor(t, files)), /openspec\/ownership\/broken\.json: not valid JSON/);
  const generator = { ...ownershipFiles({ alpha: {} }), "tests/tools/gen/bad.mjs": "export const other = 1;\n" };
  assert.match(text(await findingsFor(t, generator)), /tests\/tools\/gen\/bad\.mjs: exports no outputs array/);
});

test("a missing ownership folder fails instead of passing", async (t) => {
  assert.match(text(await findingsFor(t, {})), /openspec\/ownership is missing/);
});

test("the change option does not narrow the check", async (t) => {
  const root = makeTree(t, seededOwnershipFiles({ later: { wave: 3, prefixes: ["tests/fixtures/live/git"] } }));
  assert.equal((await check({ root, change: "skill-surfaces" })).length, 1);
});

const withOwnerMerge = (ownerMerge, extra = {}) => ({ ...ownershipFiles({ alpha: {} }, { ownerMerge }), ...extra });

test("an ownerMerge entry that names no file fails and the finding names the entry", async (t) => {
  const findings = await findingsFor(t, withOwnerMerge(["assets/contracts/clients.json"], { "assets/contracts/claude.json": "{}\n" }));
  assert.deepEqual(findings, ['openspec/ownership/_lists.json: ownerMerge entry "assets/contracts/clients.json" matches no file']);
});

test("an ownerMerge glob passes when it matches one file and fails when it matches none", async (t) => {
  const files = { "assets/contracts/claude.json": "{}\n" };
  assert.deepEqual(await findingsFor(t, withOwnerMerge(["assets/contracts/*.json", "assets/contracts/**"], files)), []);
  assert.match(text(await findingsFor(t, withOwnerMerge(["assets/other/*.json"], files))), /ownerMerge entry "assets\/other\/\*\.json" matches no file/);
});

test("every option of a brace entry must name a file", async (t) => {
  const files = { "assets/contracts/claude.json": "{}\n", "assets/contracts/codex.json": "{}\n" };
  assert.deepEqual(await findingsFor(t, withOwnerMerge(["assets/contracts/{claude,codex}.json"], files)), []);
  const missing = await findingsFor(t, withOwnerMerge(["assets/contracts/{claude,omp}.json"], files));
  assert.deepEqual(missing, ['openspec/ownership/_lists.json: ownerMerge entry "assets/contracts/{claude,omp}.json" matches no file for assets/contracts/omp.json']);
});

test("a file under node_modules or .git does not satisfy an ownerMerge entry", async (t) => {
  const files = { "node_modules/x/a.json": "{}\n", ".git/info/a.json": "{}\n" };
  assert.equal((await findingsFor(t, withOwnerMerge(["node_modules/**"], files))).length, 1);
  assert.equal((await findingsFor(t, withOwnerMerge([".git/**"], files))).length, 1);
});
