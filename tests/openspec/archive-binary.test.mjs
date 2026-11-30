import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { archive, run } from "../tools/openspec/archive.mjs";
import { refusal, setup } from "./archive-sandbox.mjs";

function stateWith(binary) {
  const state = mkdtempSync(join(tmpdir(), "archive-state-"));
  if (binary === undefined) return state;
  const target = join(state, "tools", "openspec", "node_modules", ".bin", "openspec");
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(binary, target);
  chmodSync(target, 0o755);
  return state;
}

function withoutInjectedBinary(options, env) {
  return { ...options, openspecBin: undefined, env };
}

test("without an injected binary the archive needs the locked copy and never one that PATH finds", async () => {
  const { openspec, options } = setup();
  const env = { PATH: dirname(openspec.bin), GATE_STATE_DIR: stateWith(undefined) };
  const message = await refusal(archive(withoutInjectedBinary(options("alpha"), env)));
  assert.match(message, /openspec is not installed from its lockfile/);
  assert.match(message, /npm run dev:bootstrap/);
  assert.deepEqual(openspec.calls(), []);
});

test("with the locked copy in the state folder the archive runs it", async () => {
  const { openspec, options } = setup();
  const env = { GATE_STATE_DIR: stateWith(openspec.bin) };
  const { receipt } = await archive(withoutInjectedBinary(options("alpha"), env));
  assert.equal(receipt.change, "alpha");
  assert.ok(openspec.calls().some((call) => call[0] === "archive" && call[1] === "alpha"));
});

test("a change that cannot be archived is refused before the binary is looked for", async () => {
  const { options } = setup();
  const env = { GATE_STATE_DIR: stateWith(undefined) };
  const message = await refusal(archive(withoutInjectedBinary(options("ghost"), env)));
  assert.match(message, /change ghost is not an active change/);
  assert.doesNotMatch(message, /lockfile/);
});

test("run prints the missing locked copy as a refusal and exits 1", async () => {
  const { root, stubs } = setup();
  const err = [];
  const code = await run(["alpha"], {
    root, guardsDir: stubs.dir, env: { GATE_STATE_DIR: stateWith(undefined) }, stdout: () => {}, stderr: (line) => err.push(line),
  });
  assert.equal(code, 1);
  assert.equal(err[0], "archive refused: alpha");
  assert.match(err[1], /^- openspec is not installed from its lockfile.*npm run dev:bootstrap/);
});
