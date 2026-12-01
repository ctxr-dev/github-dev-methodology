import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeEnv } from "../worktrees/lib/env.mjs";
import { ACCEPTANCE, issue, makeWorld } from "./lib/pack-world.mjs";
import { load } from "./lib/paths.mjs";

const { run: runWork } = await load("commands/work.mjs");

const output = { line: async () => {}, lines: async () => {}, errorLine: async () => {}, json: async () => {} };
const filesUnder = (dir) => readdirSync(dir, { recursive: true }).map((name) => join(dir, name)).filter((path) => statSync(path).isFile());
const claim = (env, contextPack, key = "12") => runWork([key, "--branch", "feat/twelve"], { output, runtime: env.runtime(undefined, contextPack === undefined ? {} : { contextPack }) });

test("work prints the pack after the lease lines when the context has the capability", async (t) => {
  const env = makeEnv(t);
  const world = makeWorld({ issues: [issue(12, { body: ACCEPTANCE })] });
  const result = await claim(env, world.pack);
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const at = result.lines.findIndex((line) => line.startsWith("context for 12"));
  assert.ok(at > 0, result.lines.join("\n"));
  assert.match(result.lines[0], /^lease: 12 held by /);
  assert.ok(result.lines.slice(0, at).some((line) => line.startsWith("worktree: ")));
  assert.ok(result.lines.some((line) => /^octo \(member\): .*`npm test` -> exits 0/.test(line)));
  assert.ok(result.lines.slice(at).join("\n").length <= 4000);
});

test("the pack is asked for the claimed key and the worktree folder", async (t) => {
  const env = makeEnv(t);
  const asked = [];
  const result = await claim(env, async (call) => { asked.push(call); return ["pack line"]; });
  assert.equal(asked.length, 1);
  assert.deepEqual(Object.keys(asked[0]).sort(), ["key", "path"]);
  assert.equal(asked[0].key, "12");
  assert.ok(result.lines.includes(`worktree: ${asked[0].path}`), result.lines.join("\n"));
  assert.equal(result.lines.at(-1), "pack line");
});

test("without the capability only the lease lines print and there is no error", async (t) => {
  const env = makeEnv(t);
  const result = await claim(env);
  assert.equal(result.exit, 0);
  assert.equal(result.lines.some((line) => line.startsWith("context for")), false);
  assert.match(result.lines[0], /^lease: 12 held by /);
});

test("tracker none and no brief file print the lease lines only", async (t) => {
  const env = makeEnv(t);
  const world = makeWorld({ config: { "tracker.kind": "none" }, issues: [issue(12, { body: ACCEPTANCE })] });
  const bare = await claim(makeEnv(t), undefined);
  const withPack = await claim(env, world.pack);
  assert.equal(withPack.lines.length, bare.lines.length);
  assert.equal(withPack.lines.some((line) => line.startsWith("context for")), false);
});

test("nothing is stored: no file of the Calmer home or of the repository holds the pack", async (t) => {
  const env = makeEnv(t);
  const world = makeWorld({ issues: [issue(12, { body: `${ACCEPTANCE}\nVERIFY: echo needle-from-the-ticket\n` })] });
  const result = await claim(env, world.pack);
  assert.ok(result.lines.some((line) => line.includes("needle-from-the-ticket")));
  for (const path of [...filesUnder(env.home), ...filesUnder(env.repo).filter((file) => !file.includes("/.git/"))]) {
    const body = readFileSync(path, "utf8");
    assert.equal(body.includes("needle-from-the-ticket"), false, path);
    assert.equal(body.includes("stored nowhere"), false, path);
  }
});
