import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { NO_BARRIER_REASONS, WAVE0_TOKEN_RECORD, noBarrierLines, noBarrierReason, noBarrierText } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/no-barrier.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { doctorWorld, levels } from "./lib/world.mjs";

const CLASSIC = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const FINE = "github_pat_11AAAAAAA0123456789_zzzzzzzzzzzz";
const STATED_LIMIT = "Stated limit, not a refusal: an agent that unsets GH_CONFIG_DIR or reads the keychain reaches whatever login is there.";

function calmerRepo(t, { record, name = "@ctxr/calmer" } = {}) {
  const root = tmpDir(t, "doctor-barrier-");
  writeFileSync(join(root, "package.json"), JSON.stringify({ name }));
  if (record !== undefined) {
    mkdirSync(join(root, "tests/fixtures/live/token"), { recursive: true });
    writeFileSync(join(root, WAVE0_TOKEN_RECORD), typeof record === "string" ? record : JSON.stringify(record));
  }
  return root;
}

function scene(t, { record, token, name, throws = false } = {}) {
  const calls = [];
  const exec = {
    run: (tool, args, options) => {
      calls.push({ tool, args, options });
      if (throws) throw new Error("no recorded gh");
      return token === undefined ? { status: 1, stdout: "", stderr: "no oauth token" } : { status: 0, stdout: `${token}\n`, stderr: "" };
    },
  };
  const { ports } = doctorWorld(t, { ports: { exec, repoRoot: calmerRepo(t, { record, name }) } });
  return { ports, calls };
}

const REFUSED = { rulesetDelete: "refused", deploymentApproval: "refused" };

test("C221: a recorded ruleset delete, and a recorded deployment approval, each show the line of copy item 63 (M74)", (t) => {
  const first = noBarrierLines(scene(t, { record: { ...REFUSED, rulesetDelete: "allowed" } }).ports);
  assert.deepEqual(first.map((line) => [line.id, line.level, line.message]), [["no-barrier", "warn", "In this repository the rulesets and the approval before publishing to npm are no barrier against your agent: its token can delete a ruleset."]]);
  const second = noBarrierLines(scene(t, { record: { ...REFUSED, deploymentApproval: "allowed" } }).ports);
  assert.deepEqual(second.map((line) => line.message), [noBarrierText(NO_BARRIER_REASONS.deployment)]);
});

test("C221: with both recorded as refused, and no login in the default folder, no line is shown (M74)", (t) => {
  assert.deepEqual(noBarrierLines(scene(t, { record: REFUSED }).ports), []);
  assert.deepEqual(noBarrierLines(scene(t, { record: REFUSED, token: FINE }).ports), []);
  assert.deepEqual(noBarrierLines(scene(t, {}).ports), []);
});

test("C221: a login found by the second read is yellow, states the limit and shows the line whatever the record says (M74, M570)", (t) => {
  for (const record of [REFUSED, { rulesetDelete: "allowed", deploymentApproval: "allowed" }, undefined]) {
    const lines = noBarrierLines(scene(t, { record, token: CLASSIC }).ports);
    assert.deepEqual(lines.map((line) => [line.id, line.level]), [["no-barrier", "warn"]]);
    assert.equal(lines[0].message, `${noBarrierText(NO_BARRIER_REASONS.login)} ${STATED_LIMIT}`);
  }
  assert.equal(noBarrierReason({ wave0: REFUSED, login: "found" }), NO_BARRIER_REASONS.login);
  assert.equal(noBarrierReason({ wave0: REFUSED, login: "none" }), null);
});

test("C221: doctor makes the second read itself, in the default folder, and a stale record cannot hide a new login (M89)", (t) => {
  const { ports, calls } = scene(t, { record: { ...REFUSED, login: false }, token: CLASSIC });
  const [line] = noBarrierLines(ports);
  assert.equal(line.level, "warn");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args, ["auth", "token"]);
  for (const name of ["GH_CONFIG_DIR", "GH_TOKEN", "GITHUB_TOKEN", "XDG_CONFIG_HOME"]) assert.ok(name in calls[0].options.env && calls[0].options.env[name] === undefined, name);
});

test("a repository that is not Calmer's gets no line and no gh call", (t) => {
  const { ports, calls } = scene(t, { record: { ...REFUSED, rulesetDelete: "allowed" }, token: CLASSIC, name: "someone-else" });
  assert.deepEqual(noBarrierLines(ports), []);
  assert.equal(calls.length, 0);
  assert.deepEqual(noBarrierLines({ ...ports, repoRoot: null }), []);
});

test("no line holds any part of the token", (t) => {
  const lines = noBarrierLines(scene(t, { record: REFUSED, token: CLASSIC }).ports);
  assert.equal(JSON.stringify(lines).includes("ABCDEFGH"), false);
  assert.equal(JSON.stringify(lines).includes("ghp_"), false);
});

test("a gh that cannot run, or a record that cannot be read, is a yellow line and never a silent pass", (t) => {
  const blind = noBarrierLines(scene(t, { record: REFUSED, throws: true }).ports);
  assert.deepEqual(blind.map((line) => [line.id, line.level]), [["no-barrier.login", "warn"]]);
  const broken = noBarrierLines(scene(t, { record: "{ not json" }).ports);
  assert.deepEqual(broken.map((line) => line.id), ["no-barrier.record"]);
  assert.deepEqual(levels(broken), ["warn"]);
});
