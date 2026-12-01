import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { runChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { tokenLines, tokenPrefixOf } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/environment.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";
import { SCRIPTS_DIR } from "./lib/paths.mjs";

const CLASSIC = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const PREFIX = CLASSIC.slice(0, 12);
const ENVIRONMENT = pathToFileURL(join(SCRIPTS_DIR, "core/doctor/environment.mjs")).href;

function counting(stdout, status = 0) {
  const calls = [];
  return { calls, run: (tool, args) => (calls.push([tool, ...args]), { status, stdout, stderr: "" }) };
}

const reader = (call) => `import { tokenLines, tokenPrefixOf } from ${JSON.stringify(ENVIRONMENT)};\nexport function doctorChecks(ports) {\n  ${call}\n}\n`;

test("two reads of the token prefix on one ports object run gh auth token once and give the same prefix", () => {
  const exec = counting(`${CLASSIC}\n`);
  const ports = { exec, cwd: "/work" };
  assert.equal(tokenPrefixOf(ports), PREFIX);
  assert.equal(tokenPrefixOf(ports), PREFIX);
  assert.equal(tokenLines(ports).length, 1);
  assert.deepEqual(exec.calls, [["gh", "auth", "token"]]);
});

test("a read that failed is kept as no token, and gh is not asked again", () => {
  const calls = [];
  const ports = { exec: { run: (...call) => { calls.push(call); throw new Error("no gh"); } }, cwd: "/work" };
  assert.equal(tokenPrefixOf(ports), "");
  assert.equal(tokenPrefixOf(ports), "");
  assert.equal(calls.length, 1);
});

test("a login that printed nothing is kept as no token, and gh is not asked again", () => {
  const exec = counting("\n");
  const ports = { exec, cwd: "/work" };
  assert.equal(tokenPrefixOf(ports), "");
  assert.equal(tokenPrefixOf(ports), "");
  assert.equal(exec.calls.length, 1);
});

test("another run, with its own ports object, reads the token again", () => {
  const exec = counting(CLASSIC);
  assert.equal(tokenPrefixOf({ exec, cwd: "/work" }), PREFIX);
  assert.equal(tokenPrefixOf({ exec, cwd: "/work" }), PREFIX);
  assert.equal(exec.calls.length, 2);
});

test("a prefix held for the run is the prefix only, never more of the token", () => {
  const ports = { exec: counting(CLASSIC), cwd: "/work" };
  assert.equal(tokenPrefixOf(ports).length, 12);
  assert.equal(tokenPrefixOf(ports).length, 12);
  assert.equal(JSON.stringify(tokenLines(ports)).includes(CLASSIC.slice(8)), false);
});

test("two checks of one doctor run that both read the token share one gh auth token call", async (t) => {
  const dir = writeFiles(tmpDir(t, "doctor-token-once-"), {
    "a-first.mjs": reader("return tokenLines(ports);"),
    "b-second.mjs": reader('return [{ id: "second", level: "ok", message: `prefix ${tokenPrefixOf(ports)}` }];'),
    "c-third.mjs": reader("return tokenLines(ports);"),
  });
  const exec = counting(CLASSIC);
  const { lines } = await runChecks({ dir, ports: { exec, cwd: "/work" } });
  assert.deepEqual(exec.calls, [["gh", "auth", "token"]]);
  assert.deepEqual(lines.map((line) => line.id), ["token", "second", "token"]);
  assert.equal(lines[1].message, `prefix ${PREFIX}`);
  assert.equal(lines[0].message, lines[2].message);
});
