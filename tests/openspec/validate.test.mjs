import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check } from "../tools/openspec/guards/validate.mjs";
import { regen } from "../tools/openspec/regen.mjs";
import { makeFakeOpenspec, profileText, tempDir } from "./fake-bins.mjs";

function pinnedRoot(bin) {
  const root = tempDir("validate");
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "profile.json"), profileText());
  regen({ root, bin });
  return root;
}

function withEnv(name, value, body) {
  const previous = process.env[name];
  process.env[name] = value;
  return Promise.resolve(body()).finally(() => {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  });
}

test("a tree that validates passes", async () => {
  const bin = makeFakeOpenspec();
  assert.deepEqual(await check({ root: pinnedRoot(bin), openspecBin: bin }), []);
});

test("a failing validate --all --strict fails and shows its output", async () => {
  const bin = makeFakeOpenspec();
  const root = pinnedRoot(bin);
  const failures = await withEnv("FAKE_VALIDATE_EXIT", "1", () => check({ root, openspecBin: bin }));
  assert.equal(failures.length, 1);
  assert.match(failures[0], /openspec validate --all --strict failed \(exit 1\)/);
  assert.match(failures[0], /fake validate --all --strict/);
});

test("a binary of another version fails before validate runs", async () => {
  const bin = makeFakeOpenspec("1.15.0");
  const root = pinnedRoot(makeFakeOpenspec());
  const failures = await check({ root, openspecBin: bin });
  assert.deepEqual(failures, ["openspec --version is 1.15.0, pin.json says 1.14.1"]);
});

test("a missing binary fails and does not throw", async () => {
  const root = pinnedRoot(makeFakeOpenspec());
  const failures = await check({ root, openspecBin: "/nonexistent/openspec" });
  assert.deepEqual(failures, ["openspec binary is missing or not runnable: /nonexistent/openspec"]);
});

test("a missing pin.json fails and does not throw", async () => {
  const failures = await check({ root: tempDir("nopin"), openspecBin: makeFakeOpenspec() });
  assert.deepEqual(failures, ["openspec/pin.json is missing"]);
});
