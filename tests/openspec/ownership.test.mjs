import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listChanges, specFiles } from "../tools/openspec/lib/changes.mjs";
import { DataError } from "../tools/openspec/lib/data-error.mjs";
import { loadGeneratedOutputs } from "../tools/openspec/lib/generators.mjs";
import { loadOwnership, loadOwnershipFile, parseOwnershipText } from "../tools/openspec/lib/ownership.mjs";
import { coversPath, normalizePrefix, overlapPath } from "../tools/openspec/lib/path-prefix.mjs";
import { makeRepo, makeTree, ownershipFiles, seededOwnershipFiles, writeTree } from "./tree-fixtures.mjs";

function problemsOf(load) {
  try {
    load();
  } catch (error) {
    assert.ok(error instanceof DataError, `expected a DataError, got ${error}`);
    return error.problems;
  }
  assert.fail("expected the loader to throw a DataError");
}

test("loadOwnership reads one file per change and the lists file", (t) => {
  const root = makeTree(t, seededOwnershipFiles());
  const { changes, lists } = loadOwnership(root);
  assert.deepEqual([...changes.keys()].sort(), [
    "contribute-fix-back", "process-tooling", "skill-surfaces", "w0-a", "w0-c", "w0-g",
  ]);
  assert.deepEqual(changes.get("contribute-fix-back"), {
    id: "contribute-fix-back",
    capabilities: ["contribute/flow"],
    prefixes: ["plugins/calmer/skills/calmer/SKILL.md", "commands/contribute.mjs"],
    wave: 4,
    needs: ["skill-surfaces"],
  });
  assert.equal(lists.handoff.length, 1);
  assert.deepEqual(lists.handoff[0], {
    path: "plugins/calmer/skills/calmer/SKILL.md",
    from: "skill-surfaces",
    to: "contribute-fix-back",
    after: "skill-surfaces",
  });
  assert.deepEqual(lists.ownerMerge, ["openspec/ownership/**"]);
});

test("loadOwnership normalizes prefixes with a trailing slash or glob tail", (t) => {
  const root = makeTree(t, ownershipFiles({ alpha: { prefixes: ["core/authority/**", "assets/guard/", "./docs/x.md"] } }));
  assert.deepEqual(loadOwnership(root).changes.get("alpha").prefixes, ["core/authority", "assets/guard", "docs/x.md"]);
});

test("loadOwnership accepts a string wave such as 3a", (t) => {
  const root = makeTree(t, ownershipFiles({ alpha: { wave: "3a" } }));
  assert.equal(loadOwnership(root).changes.get("alpha").wave, "3a");
});

test("loadOwnership names every malformed file in one DataError", (t) => {
  const files = ownershipFiles({ alpha: {} });
  files["openspec/ownership/broken.json"] = "{ not json";
  files["openspec/ownership/missing-keys.json"] = JSON.stringify({ capabilities: [] });
  files["openspec/ownership/bad-capability.json"] = JSON.stringify({ capabilities: ["no-area"], prefixes: [], wave: 1, needs: [] });
  files["openspec/ownership/bad-prefix.json"] = JSON.stringify({ capabilities: [], prefixes: ["core/*/x"], wave: 1, needs: [] });
  files["openspec/ownership/bad-wave.json"] = JSON.stringify({ capabilities: [], prefixes: [], wave: null, needs: [] });
  const problems = problemsOf(() => loadOwnership(makeTree(t, files)));
  const text = problems.join("\n");
  assert.match(text, /openspec\/ownership\/broken\.json: not valid JSON/);
  assert.match(text, /openspec\/ownership\/missing-keys\.json: prefixes must be an array/);
  assert.match(text, /openspec\/ownership\/missing-keys\.json: wave must be/);
  assert.match(text, /openspec\/ownership\/missing-keys\.json: needs must be an array/);
  assert.match(text, /openspec\/ownership\/bad-capability\.json: capability "no-area"/);
  assert.match(text, /openspec\/ownership\/bad-prefix\.json: prefix "core\/\*\/x"/);
  assert.match(text, /openspec\/ownership\/bad-wave\.json: wave must be/);
});

test("loadOwnership rejects a needs entry and a handoff entry that name an unknown change", (t) => {
  const files = ownershipFiles(
    { alpha: { needs: ["ghost"] } },
    { handoff: [{ path: "a.md", from: "alpha", to: "alpha", after: "missing" }] },
  );
  const text = problemsOf(() => loadOwnership(makeTree(t, files))).join("\n");
  assert.match(text, /alpha\.json: needs names unknown change "ghost"/);
  assert.match(text, /_lists\.json: handoff\[0\] after names unknown change "missing"/);
  assert.match(text, /_lists\.json: handoff\[0\] from and to must differ/);
});

test("loadOwnership rejects a change that needs itself", (t) => {
  const text = problemsOf(() => loadOwnership(makeTree(t, ownershipFiles({ alpha: { needs: ["alpha"] } })))).join("\n");
  assert.match(text, /openspec\/ownership\/alpha\.json: needs lists the change itself/);
});

test("parseOwnershipText rejects a change that needs itself", () => {
  const text = JSON.stringify({ capabilities: [], prefixes: [], wave: 1, needs: ["alpha"] });
  assert.match(problemsOf(() => parseOwnershipText("alpha", text)).join("\n"), /alpha\.json: needs lists the change itself/);
});

test("loadOwnership rejects a cycle of needs of two or three changes and names the loop", (t) => {
  const two = ownershipFiles({ alpha: { needs: ["beta"] }, beta: { needs: ["alpha"] } });
  assert.match(problemsOf(() => loadOwnership(makeTree(t, two))).join("\n"), /needs form a cycle: alpha -> beta -> alpha/);
  const three = ownershipFiles({ alpha: { needs: ["beta"] }, beta: { needs: ["gamma"] }, gamma: { needs: ["alpha"] }, delta: { needs: ["alpha"] } });
  const text = problemsOf(() => loadOwnership(makeTree(t, three))).join("\n");
  assert.match(text, /needs form a cycle: alpha -> beta -> gamma -> alpha/);
  assert.doesNotMatch(text, /delta/);
});

test("loadOwnership accepts a diamond of needs", (t) => {
  const diamond = ownershipFiles({ a: { needs: ["b", "c"] }, b: { needs: ["d"] }, c: { needs: ["d"] }, d: {} });
  assert.deepEqual([...loadOwnership(makeTree(t, diamond)).changes.keys()].sort(), ["a", "b", "c", "d"]);
});

test("loadOwnership rejects a missing folder, a missing lists file and an empty folder", (t) => {
  assert.match(problemsOf(() => loadOwnership(makeTree(t))).join("\n"), /openspec\/ownership is missing/);
  const noLists = makeTree(t, { "openspec/ownership/alpha.json": ownershipFiles({ alpha: {} })["openspec/ownership/alpha.json"] });
  assert.match(problemsOf(() => loadOwnership(noLists)).join("\n"), /_lists\.json is missing/);
  const empty = makeTree(t, ownershipFiles({}));
  assert.match(problemsOf(() => loadOwnership(empty)).join("\n"), /no ownership file/);
});

test("loadOwnership rejects a lists-style file other than _lists.json", (t) => {
  const files = ownershipFiles({ alpha: {} });
  files["openspec/ownership/_extra.json"] = "{}";
  assert.match(problemsOf(() => loadOwnership(makeTree(t, files))).join("\n"), /_extra\.json: only _lists\.json may start with an underscore/);
});

test("loadOwnershipFile reads one change and ignores the rest of the folder", (t) => {
  const files = ownershipFiles({ alpha: { capabilities: ["core/ports"], needs: [], wave: 2 } });
  delete files["openspec/ownership/_lists.json"];
  files["openspec/ownership/other.json"] = "{ not json";
  const entry = loadOwnershipFile(makeTree(t, files), "alpha");
  assert.deepEqual(entry, { id: "alpha", capabilities: ["core/ports"], prefixes: [], wave: 2, needs: [] });
});

test("loadOwnershipFile names a missing file and an invalid one", (t) => {
  const root = makeTree(t, { "openspec/ownership/bad.json": "{nope" });
  assert.deepEqual(problemsOf(() => loadOwnershipFile(root, "alpha")), ["openspec/ownership/alpha.json is missing"]);
  assert.deepEqual(problemsOf(() => loadOwnershipFile(root, "bad")), ["openspec/ownership/bad.json: not valid JSON"]);
});

test("parseOwnershipText reads the text of one ownership file and names every problem", () => {
  const text = JSON.stringify({ capabilities: ["core/ports"], prefixes: ["core/x/"], wave: "3a", needs: ["beta"] });
  assert.deepEqual(parseOwnershipText("alpha", text), {
    id: "alpha", capabilities: ["core/ports"], prefixes: ["core/x"], wave: "3a", needs: ["beta"],
  });
  assert.deepEqual(problemsOf(() => parseOwnershipText("alpha", "{nope")), ["openspec/ownership/alpha.json: not valid JSON"]);
  assert.match(problemsOf(() => parseOwnershipText("alpha", "null")).join("\n"), /alpha\.json: must be a JSON object/);
  assert.match(problemsOf(() => parseOwnershipText("alpha", "{}")).join("\n"), /alpha\.json: prefixes must be an array/);
});

test("listChanges separates active changes from archived ones and strips the archive date", (t) => {
  const root = makeTree(t, {
    "openspec/changes/alpha/proposal.md": "x",
    "openspec/changes/beta/proposal.md": "x",
    "openspec/changes/archive/2026-11-30-gamma/proposal.md": "x",
    "openspec/changes/archive/delta/proposal.md": "x",
  });
  const { active, archived } = listChanges(root);
  assert.deepEqual(active.map((c) => c.id), ["alpha", "beta"]);
  assert.deepEqual(archived.map((c) => c.id), ["gamma", "delta"]);
  assert.ok(archived[0].dir.endsWith("archive/2026-11-30-gamma"));
});

test("listChanges returns nothing for a tree without changes", (t) => {
  assert.deepEqual(listChanges(makeTree(t)), { active: [], archived: [] });
});

test("specFiles finds every nested spec.md and names its capability", (t) => {
  const root = makeTree(t, {
    "specs/locks/hooks/spec.md": "x",
    "specs/process/guards-text/spec.md": "x",
    "specs/spec.md": "x",
    "specs/locks/hooks/notes.md": "x",
    "specs/.hidden/cap/spec.md": "x",
  });
  const found = specFiles(`${root}/specs`);
  assert.deepEqual(found.map((f) => f.capability), ["locks/hooks", "process/guards-text"]);
});

test("loadGeneratedOutputs maps every output to its generator and skips the runner", async (t) => {
  const root = makeTree(t, {
    "tests/tools/gen/git-options.mjs": 'export const outputs = ["assets/guard/git-options.json"];\n',
    "tests/tools/gen/surfaces.mjs": 'export const outputs = ["commands/a.md", "./commands/b.md"];\n',
    "tests/tools/gen/cli.mjs": 'throw new Error("the runner is not a generator");\n',
  });
  const outputs = await loadGeneratedOutputs(root);
  assert.deepEqual([...outputs.entries()].sort(), [
    ["assets/guard/git-options.json", "tests/tools/gen/git-options.mjs"],
    ["commands/a.md", "tests/tools/gen/surfaces.mjs"],
    ["commands/b.md", "tests/tools/gen/surfaces.mjs"],
  ]);
});

test("loadGeneratedOutputs returns nothing when the tree has no generators", async (t) => {
  assert.equal((await loadGeneratedOutputs(makeTree(t))).size, 0);
});

test("loadGeneratedOutputs with a ref reads the generators of that commit and not the checkout", async (t) => {
  const root = makeRepo(t, { "tests/tools/gen/surfaces.mjs": 'export const outputs = ["commands/a.md"];\n' });
  writeTree(root, {
    "tests/tools/gen/surfaces.mjs": 'export const outputs = ["commands/changed.md"];\n',
    "tests/tools/gen/added.mjs": 'export const outputs = ["added.md"];\n',
  });
  assert.deepEqual([...(await loadGeneratedOutputs(root, { ref: "HEAD" })).entries()], [["commands/a.md", "tests/tools/gen/surfaces.mjs"]]);
  assert.deepEqual([...(await loadGeneratedOutputs(root)).keys()].sort(), ["added.md", "commands/changed.md"]);
});

test("loadGeneratedOutputs with a ref runs the generators from a copy that it removes", async (t) => {
  const marker = join(makeTree(t), "where");
  const source = `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(marker)}, import.meta.dirname);\nexport const outputs = ["a.md"];\n`;
  const root = makeRepo(t, { "tests/tools/gen/spy.mjs": source });
  await loadGeneratedOutputs(root, { ref: "HEAD" });
  const ranIn = readFileSync(marker, "utf8");
  assert.notEqual(ranIn, join(root, "tests", "tools", "gen"));
  assert.equal(existsSync(ranIn), false);
});

test("loadGeneratedOutputs with a ref returns nothing for a commit that has no generators", async (t) => {
  const root = makeRepo(t, { "README.md": "x\n" });
  writeTree(root, { "tests/tools/gen/added.mjs": 'export const outputs = ["added.md"];\n' });
  assert.equal((await loadGeneratedOutputs(root, { ref: "HEAD" })).size, 0);
});

test("loadGeneratedOutputs with a ref that is no commit fails", async (t) => {
  await assert.rejects(loadGeneratedOutputs(makeRepo(t, { "README.md": "x\n" }), { ref: "no-such-ref" }), /no-such-ref|failed/);
});

test("loadGeneratedOutputs reports a generator without outputs, a broken one and a shared output", async (t) => {
  const root = makeTree(t, {
    "tests/tools/gen/no-outputs.mjs": "export const other = 1;\n",
    "tests/tools/gen/broken.mjs": "export const outputs = ;\n",
    "tests/tools/gen/one.mjs": 'export const outputs = ["a/shared.json"];\n',
    "tests/tools/gen/two.mjs": 'export const outputs = ["a/shared.json"];\n',
  });
  await assert.rejects(loadGeneratedOutputs(root), (error) => {
    assert.ok(error instanceof DataError);
    const text = error.problems.join("\n");
    assert.match(text, /no-outputs\.mjs: exports no outputs array/);
    assert.match(text, /broken\.mjs: /);
    assert.match(text, /a\/shared\.json is written by both tests\/tools\/gen\/one\.mjs and tests\/tools\/gen\/two\.mjs/);
    return true;
  });
});

test("normalizePrefix keeps a file or folder path and strips slash and glob tails", () => {
  assert.equal(normalizePrefix("tests/fixtures/live/api/"), "tests/fixtures/live/api");
  assert.equal(normalizePrefix("core/authority/**"), "core/authority");
  assert.equal(normalizePrefix("assets/guard/*"), "assets/guard");
  assert.equal(normalizePrefix("./a/b.mjs"), "a/b.mjs");
  assert.equal(normalizePrefix(".github/workflows"), ".github/workflows");
});

test("normalizePrefix rejects empty, absolute, parent, glob and template paths", () => {
  for (const bad of ["", "/abs/path", "../x", "a/../b", "a/*/b", "a/{b,c}", "a/<id>", "**", "."]) {
    assert.throws(() => normalizePrefix(bad), /prefix/, bad);
  }
});

test("coversPath and overlapPath work on whole path segments", () => {
  assert.equal(coversPath("core", "core"), true);
  assert.equal(coversPath("core", "core/output.mjs"), true);
  assert.equal(coversPath("core/out", "core/output.mjs"), false);
  assert.equal(overlapPath("core", "core/output.mjs"), "core/output.mjs");
  assert.equal(overlapPath("core/output.mjs", "core"), "core/output.mjs");
  assert.equal(overlapPath("a/b", "a/b"), "a/b");
  assert.equal(overlapPath("a/b", "a/c"), null);
  assert.equal(overlapPath("core/out", "core/output.mjs"), null);
});
