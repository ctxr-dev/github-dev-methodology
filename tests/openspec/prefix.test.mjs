import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check, name } from "../tools/openspec/guards/prefix.mjs";
import {
  commitAll, git, makeRepo, makeTree, ownershipFiles, ownershipJson, SEEDED_OWNERSHIP, seededOwnershipFiles, writeTree,
} from "./tree-fixtures.mjs";

const BASE_FILES = {
  ...seededOwnershipFiles(),
  "tests/fixtures/live/api/a.json": "{}\n",
  "tests/fixtures/live/clients/c.json": "{}\n",
  "tests/tools/fetch-schema.mjs": "export {};\n",
  "tests/tools/gen/surfaces.mjs": 'export const outputs = ["commands/a.md"];\n',
  "commands/a.md": "a\n",
  "commands/other.md": "o\n",
};

function branchRepo(t, branch, extraBase = {}) {
  const root = makeRepo(t, { ...BASE_FILES, ...extraBase });
  git(root, "checkout", "-q", "-b", branch);
  return root;
}

function work(root, files = {}, removed = []) {
  writeTree(root, files);
  for (const path of removed) rmSync(join(root, path));
  commitAll(root, "work");
}

const run = (root, options = {}) => check({ root, base: "main", ...options });

test("the guard is named prefix", () => {
  assert.equal(name, "prefix");
});

test("a branch that edits only files under its own prefixes passes", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "tests/fixtures/live/api/b.json": "{}\n", "tests/tools/fetch-schema.mjs": "export const x = 1;\n" });
  assert.deepEqual(await run(root), []);
});

test("test/w0-a that edits a file under tests/fixtures/live/clients fails", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "tests/fixtures/live/clients/c.json": '{"changed":true}\n' });
  assert.deepEqual(await run(root), [
    "tests/fixtures/live/clients/c.json: outside the prefixes of w0-a in openspec/ownership/w0-a.json at main",
  ]);
});

test("the change folder of the branch and its own ownership file are always allowed", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "openspec/changes/w0-a/proposal.md": "p\n" });
  assert.deepEqual(await run(root), []);
});

test("the change folder of another change is outside", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "openspec/changes/w0-c/proposal.md": "p\n" });
  assert.equal((await run(root)).length, 1);
});

test("an edit of another change's ownership file is outside", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "openspec/ownership/w0-c.json": ownershipJson({ prefixes: ["tests/fixtures/live/api"], wave: 0 }) });
  assert.match((await run(root)).join("\n"), /openspec\/ownership\/w0-c\.json: outside the prefixes of w0-a/);
});

test("a branch that adds a prefix to its own file and edits a file under it fails", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  const widened = { ...SEEDED_OWNERSHIP["w0-a"], prefixes: [...SEEDED_OWNERSHIP["w0-a"].prefixes, "tests/fixtures/live/clients"] };
  work(root, {
    "openspec/ownership/w0-a.json": ownershipJson(widened),
    "tests/fixtures/live/clients/c.json": '{"changed":true}\n',
  });
  const findings = await run(root);
  assert.equal(findings.length, 2);
  assert.match(findings.join("\n"), /openspec\/ownership\/w0-a\.json adds the prefix "tests\/fixtures\/live\/clients"; a branch may only narrow its own ownership file/);
  assert.match(findings.join("\n"), /tests\/fixtures\/live\/clients\/c\.json: outside the prefixes of w0-a/);
});

test("a branch that removes a prefix from its own file passes", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  const narrowed = { ...SEEDED_OWNERSHIP["w0-a"], prefixes: ["tests/fixtures/live/api"] };
  work(root, { "openspec/ownership/w0-a.json": ownershipJson(narrowed) });
  assert.deepEqual(await run(root), []);
});

test("a branch that replaces a prefix by a path inside it passes, one that lists a sibling fails", async (t) => {
  const inside = branchRepo(t, "test/w0-a");
  const narrowed = { ...SEEDED_OWNERSHIP["w0-a"], prefixes: ["tests/fixtures/live/api/a.json"] };
  work(inside, { "openspec/ownership/w0-a.json": ownershipJson(narrowed) });
  assert.deepEqual(await run(inside), []);
  const sibling = branchRepo(t, "test/w0-a");
  const widened = { ...SEEDED_OWNERSHIP["w0-a"], prefixes: ["tests/fixtures/live/api", "tests/fixtures/live/apix"] };
  work(sibling, { "openspec/ownership/w0-a.json": ownershipJson(widened) });
  assert.match((await run(sibling)).join("\n"), /adds the prefix "tests\/fixtures\/live\/apix"/);
});

test("an output of a generator passes even outside the prefixes, a neighbour of it does not", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "commands/a.md": "regenerated\n" });
  assert.deepEqual(await run(root), []);
  work(root, { "commands/other.md": "edited\n" });
  assert.match((await run(root)).join("\n"), /commands\/other\.md: outside the prefixes of w0-a/);
});

const GENERATOR_PREFIXES = [...SEEDED_OWNERSHIP["w0-a"].prefixes, "tests/tools/gen/surfaces.mjs", "tests/tools/gen/extra.mjs"];
const ownsGenerators = (extra = {}) => ({ ...ownershipFiles({ "w0-a": { ...SEEDED_OWNERSHIP["w0-a"], prefixes: GENERATOR_PREFIXES } }), ...extra });

test("a generator added by the branch does not make its own outputs pass", async (t) => {
  const root = branchRepo(t, "test/w0-a", ownsGenerators());
  work(root, { "tests/tools/gen/extra.mjs": 'export const outputs = ["assets/extra.json"];\n', "assets/extra.json": "{}\n" });
  assert.deepEqual(await run(root), ["assets/extra.json: outside the prefixes of w0-a in openspec/ownership/w0-a.json at main"]);
});

test("a generator that the branch edits keeps the outputs of the base tip", async (t) => {
  const root = branchRepo(t, "test/w0-a", ownsGenerators());
  work(root, {
    "tests/tools/gen/surfaces.mjs": 'export const outputs = ["commands/a.md", "commands/other.md"];\n',
    "commands/a.md": "regenerated\n",
    "commands/other.md": "edited\n",
  });
  assert.deepEqual(await run(root), ["commands/other.md: outside the prefixes of w0-a in openspec/ownership/w0-a.json at main"]);
});

test("the generator of the checkout is never run, only the one of the base tip", async (t) => {
  const marker = join(makeTree(t), "ran");
  const root = branchRepo(t, "test/w0-a", ownsGenerators());
  const spy = `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(marker)}, "ran");\nexport const outputs = ["commands/a.md"];\n`;
  work(root, { "tests/tools/gen/surfaces.mjs": spy });
  assert.deepEqual(await run(root), []);
  assert.equal(existsSync(marker), false);
});

test("a generator of the base tip may import a file outside tests/tools", async (t) => {
  const root = branchRepo(t, "test/w0-a", ownsGenerators({
    "lib/names.mjs": 'export const OUT = "commands/a.md";\n',
    "tests/tools/gen/surfaces.mjs": 'import { OUT } from "../../../lib/names.mjs";\nexport const outputs = [OUT];\n',
  }));
  work(root, { "commands/a.md": "regenerated\n", "commands/other.md": "edited\n" });
  assert.deepEqual(await run(root), ["commands/other.md: outside the prefixes of w0-a in openspec/ownership/w0-a.json at main"]);
});

test("a generator of the base tip that exports no outputs is a finding", async (t) => {
  const root = branchRepo(t, "test/w0-a", { "tests/tools/gen/bad.mjs": "export const other = 1;\n" });
  work(root, { "tests/fixtures/live/api/b.json": "{}\n" });
  assert.deepEqual(await run(root), ["tests/tools/gen/bad.mjs: exports no outputs array of paths"]);
});

test("a branch that is not named after a change is not checked", async (t) => {
  const root = branchRepo(t, "work");
  work(root, { "tests/fixtures/live/clients/c.json": '{"changed":true}\n', "anything/else.txt": "x\n" });
  for (const branch of ["main", "chore/archive-wave-3", "integration/wave-2", "feat/ghost", "w0-a", "test/"]) {
    assert.deepEqual(await run(root, { branch }), [], branch);
  }
  assert.equal((await run(root, { branch: "test/w0-a" })).length, 2);
});

test("the branch name is read from the checkout when it is not passed", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "tests/fixtures/live/clients/c.json": '{"changed":true}\n' });
  assert.equal((await check({ root, base: "main" })).length, 1);
});

test("a rename counts the old path and the new one, and so does a deletion", async (t) => {
  const movedIn = branchRepo(t, "test/w0-a");
  work(movedIn, { "tests/fixtures/live/api/c.json": "{}\n" }, ["tests/fixtures/live/clients/c.json"]);
  assert.deepEqual(await run(movedIn), ["tests/fixtures/live/clients/c.json: outside the prefixes of w0-a in openspec/ownership/w0-a.json at main"]);
  const movedOut = branchRepo(t, "test/w0-a");
  work(movedOut, { "tests/fixtures/live/clients/a.json": "{}\n" }, ["tests/fixtures/live/api/a.json"]);
  assert.deepEqual(await run(movedOut), ["tests/fixtures/live/clients/a.json: outside the prefixes of w0-a in openspec/ownership/w0-a.json at main"]);
  const deleted = branchRepo(t, "test/w0-a");
  work(deleted, {}, ["tests/fixtures/live/clients/c.json"]);
  assert.match((await run(deleted)).join("\n"), /tests\/fixtures\/live\/clients\/c\.json: outside/);
});

test("only the branch's own commits count, not what the base gained after the fork point", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "tests/fixtures/live/api/b.json": "{}\n" });
  git(root, "checkout", "-q", "main");
  work(root, { "tests/fixtures/live/clients/later.json": "{}\n" });
  git(root, "checkout", "-q", "test/w0-a");
  assert.deepEqual(await run(root), []);
});

test("the prefixes are read at the base tip, not from the branch", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  const widened = { ...SEEDED_OWNERSHIP["w0-a"], prefixes: ["tests"] };
  work(root, { "openspec/ownership/w0-a.json": ownershipJson(widened), "tests/other/x.mjs": "x\n" });
  assert.match((await run(root)).join("\n"), /tests\/other\/x\.mjs: outside/);
});

test("a missing base, a base that is no ref and a malformed ownership file are findings", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "tests/fixtures/live/api/b.json": "{}\n" });
  assert.match((await check({ root })).join("\n"), /prefix needs the base tip as <base>/);
  assert.match((await run(root, { base: "no-such-ref" })).join("\n"), /git .* failed/);
  work(root, { "openspec/ownership/w0-a.json": "{ not json" });
  assert.match((await run(root)).join("\n"), /openspec\/ownership\/w0-a\.json: not valid JSON/);
});

test("a head commit and branch name check the pull request, not the checkout", async (t) => {
  const root = branchRepo(t, "test/w0-a");
  work(root, { "tests/fixtures/live/clients/c.json": '{"changed":true}\n' });
  const head = git(root, "rev-parse", "HEAD").trim();
  git(root, "checkout", "-q", "main");
  assert.deepEqual(await run(root, { head, branch: "test/w0-a" }), [
    "tests/fixtures/live/clients/c.json: outside the prefixes of w0-a in openspec/ownership/w0-a.json at main",
  ]);
});

const DELTA = "openspec/changes/skill-surfaces/specs/clients/skill/spec.md";

test("the archive outputs of the branch's own change pass, another change's do not", async (t) => {
  const root = branchRepo(t, "chore/skill-surfaces", { [DELTA]: "d\n" });
  work(root, {
    "openspec/changes/archive/2026-12-01-skill-surfaces/proposal.md": "p\n",
    "openspec/receipts/skill-surfaces.json": "{}\n",
    "openspec/specs/clients/skill/spec.md": "s\n",
    "openspec/changes/archive/2026-12-01-contribute-fix-back/proposal.md": "p\n",
    "openspec/receipts/contribute-fix-back.json": "{}\n",
    "openspec/specs/contribute/flow/spec.md": "s\n",
  });
  const at = "in openspec/ownership/skill-surfaces.json at main";
  assert.deepEqual(await run(root), [
    `openspec/changes/archive/2026-12-01-contribute-fix-back/proposal.md: outside the prefixes of skill-surfaces ${at}`,
    `openspec/receipts/contribute-fix-back.json: outside the prefixes of skill-surfaces ${at}`,
    `openspec/specs/contribute/flow/spec.md: outside the prefixes of skill-surfaces ${at}`,
  ]);
});

const AMEND_BASE = {
  "openspec/ownership/amend-local.json": ownershipJson({ prefixes: ["tests/tools/amend-local"], needs: ["process-tooling"] }),
  "openspec/changes/amend-local/specs/process/flow/spec.md": "d\n",
  "openspec/changes/amend-local/specs/process/new-thing/spec.md": "d\n",
  "openspec/specs/process/flow/spec.md": "s\n",
  "openspec/specs/process/local-gate/spec.md": "s\n",
  "openspec/specs/process/archive-chain/spec.md": "s\n",
};
const AMEND_AT = "in openspec/ownership/amend-local.json at main";

test("an archive writes the main specs that the deltas of its change name, existing or new", async (t) => {
  const root = branchRepo(t, "chore/amend-local", AMEND_BASE);
  work(root, {
    "openspec/changes/archive/2026-12-02-amend-local/specs/process/flow/spec.md": "d\n",
    "openspec/changes/archive/2026-12-02-amend-local/specs/process/new-thing/spec.md": "d\n",
    "openspec/receipts/amend-local.json": "{}\n",
    "openspec/specs/process/flow/spec.md": "s2\n",
    "openspec/specs/process/new-thing/spec.md": "s2\n",
  }, [
    "openspec/changes/amend-local/specs/process/flow/spec.md",
    "openspec/changes/amend-local/specs/process/new-thing/spec.md",
  ]);
  assert.deepEqual(await run(root), []);
});

test("an archive that writes a main spec its deltas do not name is refused", async (t) => {
  const root = branchRepo(t, "chore/amend-local", AMEND_BASE);
  work(root, {
    "openspec/specs/process/flow/spec.md": "s2\n",
    "openspec/specs/process/local-gate/spec.md": "s2\n",
    "openspec/specs/process/archive-chain/spec.md": "s2\n",
  });
  assert.deepEqual(await run(root), [
    `openspec/specs/process/archive-chain/spec.md: outside the prefixes of amend-local ${AMEND_AT}`,
    `openspec/specs/process/local-gate/spec.md: outside the prefixes of amend-local ${AMEND_AT}`,
  ]);
});

test("owning a capability does not let an archive write a file of it that no delta names", async (t) => {
  const root = branchRepo(t, "chore/skill-surfaces", {
    [DELTA]: "d\n",
    "openspec/specs/clients/skill/spec.md": "s\n",
    "openspec/specs/clients/skill/notes.md": "n\n",
  });
  work(root, { "openspec/specs/clients/skill/spec.md": "s2\n", "openspec/specs/clients/skill/notes.md": "n2\n" });
  assert.deepEqual(await run(root), [
    "openspec/specs/clients/skill/notes.md: outside the prefixes of skill-surfaces in openspec/ownership/skill-surfaces.json at main",
  ]);
});

test("the deltas are read at the base tip, so a branch cannot name a main spec by adding a delta", async (t) => {
  const root = branchRepo(t, "chore/amend-local", AMEND_BASE);
  work(root, {
    "openspec/changes/amend-local/specs/process/local-gate/spec.md": "d\n",
    "openspec/specs/process/local-gate/spec.md": "s2\n",
  });
  assert.deepEqual(await run(root), [`openspec/specs/process/local-gate/spec.md: outside the prefixes of amend-local ${AMEND_AT}`]);
});
