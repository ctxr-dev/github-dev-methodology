import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checks, genericProblems, sourcesOf, versionProblems } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/request-layer.mjs";
import { loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { REPO_ROOT, SINKS_DIR, tmpDir } from "./lib/paths.mjs";

const core = (source) => [["core/request/x.mjs", source]];

test("the real core request files import nothing from providers or clients and hold no GitHub word", () => {
  const files = sourcesOf(REPO_ROOT, "core/request");
  const names = files.map(([path]) => path);
  for (const name of ["budget", "kv", "scheduler", "store", "timing", "poll", "errors", "directory"]) assert.ok(names.includes(`core/request/${name}.mjs`), name);
  assert.deepEqual(genericProblems(files), []);
});

test("a core file that imports a provider or a client is caught in every import form", () => {
  for (const source of [
    'import { x } from "../../providers/github/transport.mjs";',
    "import { x } from '../../clients/claude.mjs';",
    'export * from "../providers/x.mjs";',
    'const loaded = await import("../../providers/github/transport.mjs");',
    'import "../clients/omp.mjs";',
    'import x from "./providers/x.mjs";',
  ]) assert.ok(genericProblems(core(source)).some((problem) => /imports a provider or a client/.test(problem)), source);
});

test("a GitHub word in a core file is caught and a harmless word is not", () => {
  for (const source of ['const url = "https://api.github.com";', "const tool = 'gh api';", "const q = 'GraphQL';", "// a GitHub note"]) {
    assert.equal(genericProblems(core(source)).length, 1, source);
  }
  assert.deepEqual(genericProblems(core("const ghost = 1; const light = 2;")), []);
});

test("the API version has exactly one home, and moving or copying it is caught", () => {
  assert.deepEqual(versionProblems(sourcesOf(REPO_ROOT)), []);
  const transport = ["providers/github/transport.mjs", 'export const API_VERSION = "2026-03-10"; export const VERSION_HEADER = "X-GitHub-Api-Version";'];
  assert.equal(versionProblems([transport, ["core/request/x.mjs", 'const v = "2026-03-10";']]).length, 1);
  assert.equal(versionProblems([transport, ["commands/y.mjs", "const h = 'x-github-api-version: 1';"]]).length, 1);
  assert.equal(versionProblems([["commands/y.mjs", 'const v = "2026-03-10";']]).length, 1);
  assert.equal(versionProblems([]).length, 1);
});

test("the sink file maps the kind that the request layer writes, and its file name equals its slice", () => {
  const { kinds } = loadSinks(SINKS_DIR);
  assert.equal(kinds.get("ratelimit-dir").slice, "request-layer");
  assert.equal(kinds.get("ratelimit-dir").mode, "machine");
});

test("the release check names a sink file that stops mapping the store kind", async (t) => {
  const root = tmpDir(t);
  const sinks = join(root, "plugins/calmer/skills/calmer/assets/sinks");
  mkdirSync(sinks, { recursive: true });
  const only = { v: 2, slice: "request-layer", kinds: [{ kind: "ratelimit-dir", pattern: "state/*/*/.created", mode: "machine", fields: {} }] };
  writeFileSync(join(sinks, "request-layer.json"), JSON.stringify(only));
  const sinkCheck = checks.find((check) => check.name === "request-layer sink file maps its kind");
  assert.deepEqual(await sinkCheck.run(root), ['assets/sinks/request-layer.json must map the file kind "ratelimit-store"']);
});

test("every release check of this slice passes on the real tree", async () => {
  assert.equal(checks.length, 4);
  for (const check of checks) assert.deepEqual(await check.run(REPO_ROOT), [], check.name);
});
