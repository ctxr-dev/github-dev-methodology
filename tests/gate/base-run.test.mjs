import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync, symlinkSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { materialize, runFromBase } from "../tools/gate/base-tooling.mjs";
import { bufferIo } from "../tools/gate/cli.mjs";
import { coversPath, normalizePrefix } from "../tools/gate/fingerprint.mjs";
import { REPO_ROOT, makeRepo, put, tempDir } from "./helpers.mjs";

const GATE = resolve(REPO_ROOT, "tests", "tools", "gate");
const PROBE = `export async function main(argv, io, context) {
  io.out(JSON.stringify({ file: import.meta.url, argv, context }));
  return 7;
}
`;
const THROWING = `export async function main(argv, io) {
  io.out(JSON.stringify({ file: import.meta.url }));
  throw new Error("boom");
}
`;

function relativeImports(file) {
  const source = readFileSync(file, "utf8");
  const found = [
    ...source.matchAll(/\bfrom\s+"(\.[^"]*)"/g),
    ...source.matchAll(/\bimport\(\s*"(\.[^"]*)"\s*\)/g),
    ...source.matchAll(/new URL\(\s*"(\.[^"]*)"\s*,\s*import\.meta\.url/g),
  ];
  return found.map((match) => resolve(dirname(file), match[1]));
}

function closure(entries) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (file.endsWith(".mjs")) queue.push(...relativeImports(file));
  }
  return [...seen].map((file) => relative(REPO_ROOT, file).split(sep).join("/")).sort();
}

const gateFiles = (...names) => names.map((name) => `tests/tools/gate/${name}.mjs`).sort();
const SHARED = ["base-tooling", "cli", "errors", "fingerprint", "git"];

test("the entry runs from a temporary copy of the base tip and the copy is removed afterwards", async () => {
  const repo = makeRepo({ extra: { "tests/tools/gate/probe.mjs": PROBE } });
  const io = bufferIo({ cwd: repo.root });
  const code = await runFromBase({ cwd: repo.root, base: repo.head(), entry: "probe.mjs", argv: ["a"], io, context: { k: 1 } });
  assert.equal(code, 7);
  const seen = JSON.parse(io.stdout());
  const file = fileURLToPath(seen.file);
  assert.match(file, /gate-base-/);
  assert.equal(file.startsWith(repo.root), false);
  assert.deepEqual([seen.argv, seen.context], [["a"], { k: 1 }]);
  assert.equal(existsSync(dirname(file)), false);
});

test("the copy is removed when the entry throws", async () => {
  const repo = makeRepo({ extra: { "tests/tools/gate/probe.mjs": THROWING } });
  const io = bufferIo({ cwd: repo.root });
  await assert.rejects(runFromBase({ cwd: repo.root, base: repo.head(), entry: "probe.mjs", argv: [], io, context: {} }), /boom/);
  assert.equal(existsSync(dirname(fileURLToPath(JSON.parse(io.stdout()).file))), false);
});

test("a base tip without the entry is the owner's: exit 4", async () => {
  const repo = makeRepo();
  await assert.rejects(
    runFromBase({ cwd: repo.root, base: repo.head(), entry: "absent.mjs", argv: [], io: bufferIo(), context: {} }),
    (error) => error.code === 4 && /no gate tooling/.test(error.message),
  );
});

test("materialize writes the exact bytes and the executable bit and skips symlinks", () => {
  const repo = makeRepo();
  const bytes = Buffer.from([0, 255, 10, 13, 10, 10, 0, 1, 2]);
  put(repo.root, "tests/tools/gate/blob.bin", bytes);
  put(repo.root, "tests/tools/gate/empty.txt", "");
  symlinkSync("blob.bin", join(repo.root, "tests/tools/gate/link.bin"));
  repo.commit("blobs");
  const dir = tempDir("gate-materialize-");
  materialize({ cwd: repo.root, commit: repo.head(), prefixes: ["tests/tools/gate", ".githooks"], dir });
  assert.deepEqual(readFileSync(join(dir, "tests/tools/gate/blob.bin")), bytes);
  assert.equal(readFileSync(join(dir, "tests/tools/gate/empty.txt")).length, 0);
  assert.ok(statSync(join(dir, ".githooks/pre-push")).mode & 0o100);
  assert.equal(existsSync(join(dir, "tests/tools/gate/link.bin")), false);
});

test("a launcher reaches only the loader, the plumbing and, for a push, the list of gated refs, never the code that judges", () => {
  assert.deepEqual(closure([join(GATE, "merge.mjs")]), gateFiles(...SHARED, "merge"));
  assert.deepEqual(closure([join(GATE, "pre-push.mjs")]), gateFiles(...SHARED, "gated-refs", "pre-push", "push-lines"));
});

test("every file that the merge and push logic loads lies under a prefix that the base copy holds", () => {
  const { prefixes } = JSON.parse(readFileSync(join(REPO_ROOT, "openspec", "ownership", "process-tooling.json"), "utf8"));
  const held = prefixes.map(normalizePrefix);
  const loaded = closure([join(GATE, "merge-run.mjs"), join(GATE, "pre-push-run.mjs")]);
  assert.ok(loaded.length > 10);
  assert.deepEqual(loaded.filter((path) => !held.some((prefix) => coversPath(prefix, path))), []);
});
