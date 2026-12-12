import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { USER_FACING_ERRORS, createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { composeWorld } from "./lib/compose-world.mjs";
import { seededMasker } from "./lib/masker.mjs";
import { SCRIPTS_DIR, tmpDir } from "./lib/tmp.mjs";

const INTERNAL_ERRORS = Object.freeze(["FolderError", "GitReadCut", "RegistryError", "ScanBudgetError"]);
const STACK_LINE = /\n\s+at /;
const MODULE_OF = (path) => pathToFileURL(join(SCRIPTS_DIR, path)).href;

function throwing(t, imports, expression) {
  const dir = tmpDir(t, "thrown-");
  const lines = imports.map(([name, path]) => `import { ${name} } from ${JSON.stringify(MODULE_OF(path))};`);
  writeFileSync(join(dir, "boom.mjs"), `${lines.join("\n")}\nexport const meta = { description: "boom", usage: "calmer boom" };\nexport async function run() {\n  throw ${expression};\n}\n`);
  return dir;
}

async function runBoom(dir) {
  const written = { out: [], err: [] };
  const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker: seededMasker() });
  const exit = await main(["boom"], { commandsDir: dir, output, loadMasker: async () => seededMasker() });
  resetMasker();
  return { exit, err: written.err.join(""), out: written.out.join("") };
}

const CASES = [
  ["ConfigError", [["ConfigError", "core/config/layers.mjs"]], 'new ConfigError("the layer is broken")', 1],
  ["ConfigError usage", [["usageError", "core/config/layers.mjs"]], 'usageError("say which key")', 2],
  ["ConfigError conflict", [["ConfigError", "core/config/layers.mjs"]], 'new ConfigError("repository taken", "conflict")', 5],
  ["ExecRefused", [["ExecRefused", "core/exec.mjs"]], 'new ExecRefused("git is not recorded")', 1],
  ["SendRefused", [["SendRefused", "core/secrets/mask.mjs"]], 'new SendRefused("secret", "1 possible secret found")', 1],
  ["IncompatibleFormat", [["IncompatibleFormat", "core/fs-atomic.mjs"]], 'new IncompatibleFormat("this file needs calmer 3")', 6],
  ["StoreUnavailable", [["StoreUnavailable", "core/request/errors.mjs"]], 'new StoreUnavailable("format", "calmer: the rate-limit file is from another version")', 7],
  ["RateLimited", [["RateLimited", "core/request/errors.mjs"]], "new RateLimited(Date.now() + 60000)", 3],
  ["NamingError", [["NamingError", "core/naming/errors.mjs"]], 'new NamingError("bad-name", "the branch name has no key")', 2],
  ["LeaseError", [["LeaseError", "core/leases/record.mjs"]], 'new LeaseError("the head is held", 5)', 5],
  ["UpstreamRefused", [["UpstreamRefused", "providers/github/upstream.mjs"]], 'new UpstreamRefused("fork_name_taken", "the fork name is taken by a repository that is not a fork")', 1],
];

for (const [label, imports, expression, exit] of CASES) {
  test(`a thrown ${label} prints its own message as one line with exit ${exit}`, async (t) => {
    const probe = await import(MODULE_OF(imports[0][1]));
    const thrown = new Function(...imports.map(([name]) => name), `return ${expression};`)(...imports.map(([name]) => probe[name]));
    const run = await runBoom(throwing(t, imports, expression));
    assert.equal(run.exit, exit);
    const own = thrown.message.replace(/^calmer: /, "").slice(0, 24);
    assert.match(run.err, /^calmer: /);
    assert.ok(run.err.includes(own), run.err);
    assert.equal(run.err.trim().split("\n").length, 1, run.err);
    assert.doesNotMatch(run.err, /unexpected error/);
    assert.doesNotMatch(run.err, STACK_LINE);
  });
}

test("an error that no class defines as user-facing keeps its stack and exit 1", async (t) => {
  const dir = throwing(t, [], 'new Error("the table is gone")');
  const run = await runBoom(dir);
  assert.equal(run.exit, 1);
  assert.match(run.err, /^calmer: unexpected error: Error: the table is gone\n\s+at /);
});

test("a corrupt layer through the real dispatcher prints one line and no stack", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const run = await w.inProcess(["merge", "5"]);
  assert.equal(run.exit, 1);
  assert.equal(run.err.trim().split("\n").length, 1, run.err);
  assert.match(run.err, /^calmer: .*is not valid JSON and was moved to /);
  assert.doesNotMatch(run.err, /unexpected error/);
  assert.doesNotMatch(run.err, STACK_LINE);
});

function errorClassesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return errorClassesUnder(path);
    return name.endsWith(".mjs") ? [...readFileSync(path, "utf8").matchAll(/class (\w+) extends Error/g)].map((found) => found[1]) : [];
  });
}

test("every error class of the scripts is either user-facing or named internal", () => {
  const declared = errorClassesUnder(SCRIPTS_DIR);
  assert.ok(declared.length > 15);
  const known = new Set([...Object.keys(USER_FACING_ERRORS), ...INTERNAL_ERRORS]);
  assert.deepEqual(declared.filter((name) => !known.has(name)), []);
  assert.deepEqual([...known].filter((name) => !declared.includes(name)), []);
});
