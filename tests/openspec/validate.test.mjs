import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check } from "../tools/openspec/guards/validate.mjs";
import { regen } from "../tools/openspec/regen.mjs";
import { makeFakeOpenspec, profileText, tempDir } from "./fake-bins.mjs";

const COMMAND = "openspec validate --all --strict --json";

function pinnedRoot(bin) {
  const root = tempDir("validate");
  mkdirSync(join(root, "openspec"), { recursive: true });
  writeFileSync(join(root, "openspec", "profile.json"), profileText());
  regen({ root, bin });
  return root;
}

function withEnv(values, body) {
  const previous = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
  Object.assign(process.env, values);
  return Promise.resolve(body()).finally(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
}

async function checkWith(values) {
  const bin = makeFakeOpenspec();
  const root = pinnedRoot(bin);
  return withEnv(values, () => check({ root, openspecBin: bin }));
}

test("a tree that validates passes", async () => {
  const bin = makeFakeOpenspec();
  assert.deepEqual(await check({ root: pinnedRoot(bin), openspecBin: bin }), []);
});

test("a failing validate fails and names the invalid item and its issue", async () => {
  const failures = await checkWith({ FAKE_VALIDATE_EXIT: "1", FAKE_VALIDATE_INVALID: "1" });
  assert.equal(failures.length, 1);
  assert.match(failures[0], new RegExp(`^${COMMAND} failed \\(exit 1\\)\\n`));
  assert.match(failures[0], /change\/item-0: \[ERROR\] specs\/a\/spec\.md: fake validate --all --strict --json rejected it/);
  assert.doesNotMatch(failures[0], /item-1/);
});

test("a validate that exits 0 and validated no item fails", async () => {
  assert.deepEqual(await checkWith({ FAKE_VALIDATE_ITEMS: "0" }), [`${COMMAND} validated no item: openspec/ holds no change and no spec`]);
});

test("a report with an invalid item fails even when the exit status is 0", async () => {
  const failures = await checkWith({ FAKE_VALIDATE_INVALID: "2" });
  assert.equal(failures.length, 1);
  assert.match(failures[0], new RegExp(`^${COMMAND} failed \\(exit 0\\)\\n`));
  assert.match(failures[0], /item-0/);
  assert.match(failures[0], /item-1/);
});

test("a failing validate that prints no report shows the tail of its output", async () => {
  const failures = await checkWith({ FAKE_VALIDATE_EXIT: "2", FAKE_VALIDATE_RAW: "Error: cannot read openspec/" });
  assert.equal(failures.length, 1);
  assert.match(failures[0], new RegExp(`^${COMMAND} printed no readable report \\(exit 2\\)\\n`));
  assert.match(failures[0], /Error: cannot read openspec\//);
});

test("a validate that exits 0 and prints no report fails", async () => {
  const failures = await checkWith({ FAKE_VALIDATE_RAW: "- Validating...\nNo items found to validate." });
  assert.equal(failures.length, 1);
  assert.match(failures[0], /printed no readable report \(exit 0\)/);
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
