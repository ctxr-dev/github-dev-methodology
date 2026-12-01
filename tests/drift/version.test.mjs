import assert from "node:assert/strict";
import { test } from "node:test";
import { compareVersions, parseVersion } from "../../plugins/calmer/skills/calmer/scripts/core/drift/version.mjs";

test("a version is read with the pattern of the row and nothing else", () => {
  assert.equal(parseVersion("gh version 2.104.0 (2026-11-12)\nhttps://github.com/cli/cli", "gh version (\\d+\\.\\d+\\.\\d+)"), "2.104.0");
  assert.equal(parseVersion("codex-cli 0.134.0", "codex-cli (\\d+\\.\\d+\\.\\d+)"), "0.134.0");
  assert.equal(parseVersion("omp/19.3.0", "omp/(\\d+\\.\\d+\\.\\d+)"), "19.3.0");
  assert.equal(parseVersion("2.1.145 (Claude Code)", "(\\d+\\.\\d+\\.\\d+) \\(Claude Code\\)"), "2.1.145");
});

test("text that does not match, a capture that is not a number and a missing text give null", () => {
  assert.equal(parseVersion("gh version unknown", "gh version (\\d+\\.\\d+\\.\\d+)"), null);
  assert.equal(parseVersion("tool abc", "tool (\\w+)"), null);
  assert.equal(parseVersion("tool 1.2.3-beta", "tool (\\S+)"), null);
  assert.equal(parseVersion(undefined, "x (\\d+)"), null);
  assert.equal(parseVersion("x 1", "x \\d+"), null);
});

test("versions compare by number and not by text", () => {
  assert.equal(compareVersions("2.10.0", "2.9.0"), 1);
  assert.equal(compareVersions("2.9.0", "2.10.0"), -1);
  assert.equal(compareVersions("0.134.0", "0.148"), -1);
  assert.equal(compareVersions("0.148.0", "0.148"), 0);
  assert.equal(compareVersions("1.0", "1.0.0"), 0);
  assert.equal(compareVersions("18.14.1", "18.14.1"), 0);
  assert.equal(compareVersions("19.3.0", "18.14.1"), 1);
});

test("a part that is not a number is refused and never compared", () => {
  assert.throws(() => compareVersions("1.x", "1.0"), TypeError);
  assert.throws(() => compareVersions("1.0", ""), TypeError);
});
