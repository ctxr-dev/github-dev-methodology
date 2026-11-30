import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { makeFakeOpenspec, profileText } from "./fake-bins.mjs";

const TOOLS = join(import.meta.dirname, "..", "tools");

const scratch = () => realpathSync(mkdtempSync(join(tmpdir(), "entry-")));

function linkTo(target) {
  const link = join(scratch(), "entry.mjs");
  symlinkSync(target, link);
  return link;
}

function runNode(script, args, { cwd, env }) {
  return spawnSync(process.execPath, [script, ...args], { cwd, env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
}

function stateWithOpenspec(version = "1.14.1") {
  const state = scratch();
  const bin = join(state, "tools", "openspec", "node_modules", ".bin", "openspec");
  mkdirSync(dirname(bin), { recursive: true });
  copyFileSync(makeFakeOpenspec(version), bin);
  chmodSync(bin, 0o755);
  return state;
}

function copiedRepo() {
  const repo = scratch();
  for (const folder of ["openspec", "gate"]) cpSync(join(TOOLS, folder), join(repo, "tests", "tools", folder), { recursive: true });
  mkdirSync(join(repo, "openspec"), { recursive: true });
  writeFileSync(join(repo, "openspec", "profile.json"), profileText());
  return repo;
}

test("the dispatcher runs when it is started through a symlinked path", () => {
  const result = runNode(linkTo(join(TOOLS, "openspec", "cli.mjs")), ["guard", "refs"], { cwd: scratch(), env: {} });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^refs: ok$/m);
});

test("the dispatcher prints the usage for an unknown command through a symlinked path", () => {
  const result = runNode(linkTo(join(TOOLS, "openspec", "cli.mjs")), ["nope"], { cwd: scratch(), env: {} });
  assert.equal(result.status, 64);
  assert.match(result.stderr, /^usage:/m);
});

test("regen runs when it is started through a symlinked path", () => {
  const repo = copiedRepo();
  const link = linkTo(join(repo, "tests", "tools", "openspec", "regen.mjs"));
  const result = runNode(link, [], { cwd: scratch(), env: { GATE_STATE_DIR: stateWithOpenspec() } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^regenerated 62 files with OpenSpec 1\.14\.1$/m);
  assert.ok(existsSync(join(repo, "openspec", "pin.json")));
});

test("regen without the locked copy fails and names npm run dev:bootstrap, though a copy is on PATH", () => {
  const repo = copiedRepo();
  const onPath = dirname(makeFakeOpenspec());
  const env = { PATH: `${onPath}:${process.env.PATH}`, GATE_STATE_DIR: scratch() };
  const result = runNode(join(repo, "tests", "tools", "openspec", "regen.mjs"), [], { cwd: repo, env });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /openspec is not installed from its lockfile.*npm run dev:bootstrap/);
  assert.equal(existsSync(join(repo, "openspec", "pin.json")), false);
});
