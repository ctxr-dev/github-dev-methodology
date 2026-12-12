import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { HANG_GUARD_MS, PLUGIN_SOURCE, copyProduct } from "./lib/sandbox.mjs";
import { bashCall, fakeCtx, makeAccount } from "./lib/omp-tree.mjs";
import { OTHER_LABELS, REAL, makeRoots } from "./lib/plugin-roots.mjs";

const CALMER = join("skills", "calmer", "scripts", "calmer.mjs");
const HOOK_PROCESS = join("skills", "calmer", "scripts", "clients", "hook-process.mjs");
const START_CHECK = /realpathSync\(process\.argv\[1\]\) === realpathSync\(fileURLToPath\(import\.meta\.url\)\)/;
const HAND_BUILT_URL = /file:\/\/\$\{|["'`]file:\/\/["'`]\s*\+/;
const SOURCE_FILE = /\.(?:mjs|cjs|js)$/;

let product;
let roots;

before(() => {
  product = copyProduct();
  roots = makeRoots(product);
});
after(() => product.drop());

function helpOf(label) {
  const env = { PATH: process.env.PATH, HOME: product.root };
  const result = spawnSync(process.execPath, [join(roots.get(label), CALMER), "help"], { cwd: product.root, env, encoding: "utf8", timeout: HANG_GUARD_MS });
  return { status: result.status, stdout: result.stdout };
}

const shippedSources = () => readdirSync(PLUGIN_SOURCE, { recursive: true })
  .filter((path) => SOURCE_FILE.test(path) && !path.split("/").includes("node_modules"))
  .map((path) => ({ path, text: readFileSync(join(PLUGIN_SOURCE, path), "utf8") }));

test("calmer.mjs prints its help from the real path", () => {
  const control = helpOf(REAL);
  assert.equal(control.status, 0);
  assert.match(control.stdout, /^Everyday commands:/);
});

for (const label of OTHER_LABELS) {
  test(`calmer.mjs prints its help when the plugin root is ${label}`, () => {
    assert.deepEqual(helpOf(label), helpOf(REAL));
  });
}

for (const label of OTHER_LABELS) {
  test(`the OMP stage two judges calls when the plugin root is ${label}`, async (t) => {
    const sandbox = makeAccount(t);
    const ctx = fakeCtx({ cwd: sandbox.account });
    let stage;
    await assert.doesNotReject(async () => {
      const { start } = await import(pathToFileURL(join(roots.get(label), "omp", "stage2.js")).href);
      stage = await start({ account: sandbox.account, cwd: sandbox.account, env: {}, fallback: () => undefined });
    });
    t.after(() => stage.close());
    assert.equal(await stage.toolCall(bashCall("ls -la", "p1"), ctx), undefined);
    const denied = await stage.toolCall(bashCall("calmer probe", "p2"), ctx);
    assert.equal(denied.block, true);
    assert.match(denied.reason, /as designed/);
  });
}

test("every start check of a shipped script resolves both paths with realpathSync", () => {
  const entries = shippedSources().filter(({ text }) => text.includes("process.argv[1]"));
  assert.deepEqual(entries.map(({ path }) => path).sort(), [CALMER, HOOK_PROCESS].sort());
  for (const { path, text } of entries) {
    for (const line of text.split("\n").filter((each) => each.includes("process.argv[1]"))) assert.match(line, START_CHECK, path);
  }
});

test("no shipped script builds a file URL out of a path by hand", () => {
  const sources = shippedSources();
  assert.ok(sources.length > 100);
  assert.deepEqual(sources.filter(({ text }) => HAND_BUILT_URL.test(text)).map(({ path }) => path), []);
});
