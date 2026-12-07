import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { OMP, SCRIPTS, ompFiles, readSources, scriptFiles } from "./lib/files.mjs";
import { hasComputedImport } from "./lib/imports.mjs";
import { ompSinkViolations } from "./lib/omp-sinks.mjs";
import { sinkViolations, unresolvedKinds } from "./lib/sinks.mjs";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";

const at = (path) => `${SCRIPTS}/${path}`;
const slice = (entries) => new Map(Object.entries(entries).map(([path, source]) => [at(path), source]));
const check = (entries) => sinkViolations(slice(entries), { hasComputedImport });

test("only the three seams and exec.mjs touch stdout, a file, a child process or the network", () => {
  assert.deepEqual(sinkViolations(readSources(REPO_ROOT, scriptFiles(REPO_ROOT)), { hasComputedImport }), []);
});

test("a slice file that writes to stdout, a file, a child, the network or a worker fails and is named", () => {
  const cases = {
    "core/a.mjs": "process.stdout.write('x');\n",
    "core/b.mjs": "import { writeFileSync } from 'node:fs';\nwriteFileSync('x', 'y');\n",
    "core/c.mjs": "import { spawn } from 'node:child_process';\n",
    "core/d.mjs": "const r = await fetch('https://example.com');\n",
    "core/e.mjs": "import { Worker } from 'node:worker_threads';\n",
    "core/f.mjs": "console.log('x');\n",
    "core/g.mjs": "import { rename } from 'node:fs/promises';\n",
  };
  const found = check(cases);
  for (const name of Object.keys(cases)) assert.ok(found.some((line) => line.startsWith(at(name))), name);
});

test("an inherited stream and every hidden spelling fail", () => {
  const found = check({
    "core/a.mjs": "spawn('x', [], { stdio: 'inherit' });\n", "core/b.mjs": "eval('1');\n", "core/c.mjs": "const f = new Function('return 1');\n",
    "core/d.mjs": "const p = process['std' + 'out'];\n", "core/e.mjs": "globalThis.process.stdout;\n", "core/f.mjs": "const m = await import(name);\n", "core/g.mjs": "const r = require('fs');\n",
  });
  for (const name of ["a", "b", "c", "d", "e", "f", "g"]) assert.ok(found.some((line) => line.startsWith(at(`core/${name}.mjs`))), name);
});

test("only the dispatcher, the release validator and the doctor loader may import a module by a computed name", () => {
  const computed = "const loaded = await import(pathToFileURL(file).href);\n";
  for (const allowed of ["calmer.mjs", "commands/validate-release.mjs", "commands/validate-release/core-seams.mjs", "core/doctor/discover.mjs"]) assert.deepEqual(check({ [allowed]: computed }), [], allowed);
  for (const refused of ["core/doctor/other.mjs", "core/doctor-checks/core-seams.mjs", "core/doctor/discover-more.mjs", "commands/doctor.mjs"]) assert.equal(check({ [refused]: computed }).length, 1, refused);
});

test("a seam is exempt only from its own rule", () => {
  assert.deepEqual(check({ "core/exec.mjs": "import { spawn } from 'node:child_process';\nconst bad = 'inherit';\n", "core/fs-atomic.mjs": "writeFileSync(a, b);\n", "core/output.mjs": "process.stdout.write('x');\n" }), []);
  assert.equal(check({ "core/output.mjs": "import { spawn } from 'node:child_process';\n" }).length, 1);
  assert.equal(check({ "core/fs-atomic.mjs": "process.stdout.write('x');\n" }).length, 1);
  assert.equal(check({ "core/secrets/engine.mjs": "import { Worker } from 'node:worker_threads';\n" }).length, 0);
  assert.equal(check({ "core/request/transport.mjs": "await fetch(u);\n" }).length, 0);
});

test("a file kind that no sink file maps fails the sink test", () => {
  const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
  assert.deepEqual(unresolvedKinds(readSources(REPO_ROOT, scriptFiles(REPO_ROOT)), sinks.kinds), []);
  const found = unresolvedKinds(slice({ "core/x.mjs": 'atomic.writeKind("mystery", path, value);\natomic.readKind("preview", path);\n' }), sinks.kinds);
  assert.deepEqual(found, [`${at("core/x.mjs")} uses the file kind "mystery", which no sink file maps`]);
});

const WORKER = "import { Worker } from 'node:worker_threads';\n";
const inOmp = (entries) => new Map(Object.entries(entries).map(([name, source]) => [`${OMP}/${name}`, source]));

test("the OMP extension files start no worker thread except the mask host", () => {
  assert.ok(ompFiles(REPO_ROOT).includes(`${OMP}/maskhost.js`));
  assert.deepEqual(ompSinkViolations(readSources(REPO_ROOT, ompFiles(REPO_ROOT))), []);
});

test("an OMP extension file other than maskhost.js that starts a worker thread fails and is named", () => {
  const found = ompSinkViolations(inOmp({ "handlers.js": WORKER, "late.js": 'const { Worker } = require("node:worker_threads");\n' }));
  assert.deepEqual(found, [`${OMP}/handlers.js starts a worker thread outside its seam (worker)`, `${OMP}/late.js starts a worker thread outside its seam (worker)`]);
});

test("maskhost.js may start a worker thread only under its own name and folder", () => {
  assert.deepEqual(ompSinkViolations(inOmp({ "maskhost.js": WORKER })), []);
  assert.equal(ompSinkViolations(inOmp({ "maskhost.mjs": WORKER, "sub/maskhost.js": WORKER, "core/secrets/engine.mjs": WORKER })).length, 3);
  const hostSource = readFileSync(join(REPO_ROOT, OMP, "maskhost.js"), "utf8");
  assert.equal(ompSinkViolations(inOmp({ "other.js": hostSource })).length, 1);
  assert.equal(check({ "maskhost.js": WORKER }).length, 1);
});

test("the OMP scan reads the OMP folder only, and no rule but the worker rule reaches it", () => {
  assert.deepEqual(ompSinkViolations(slice({ "core/a.mjs": WORKER })), []);
  assert.deepEqual(ompSinkViolations(inOmp({ "stamps.js": "import { writeFileSync } from 'node:fs';\nprocess.stdout.write('x');\n" })), []);
});
