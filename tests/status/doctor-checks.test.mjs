import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { load } from "./lib/paths.mjs";

const { doctorChecks } = await load("core/doctor-checks/status-context-split.mjs");

const world = (files) => {
  const base = mkdtempSync(join(tmpdir(), "doctor-split-ports-"));
  const root = join(base, "repo");
  const account = join(base, "account");
  mkdirSync(account, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  mkdirSync(root, { recursive: true });
  return { root, account };
};

test("doctorChecks says that Calmer's default applies when no file has a size rule", () => {
  const { root, account } = world({ "AGENTS.md": "Use tabs.\n" });
  assert.deepEqual(doctorChecks({ repoRoot: root, account }), [{ id: "size-rule", level: "ok", message: "no rule about pull request size was found in your own files, so Calmer's default applies" }]);
});

test("doctorChecks lists the rule with its place, reading the repository root before the working folder", () => {
  const { root, account } = world({ "AGENTS.md": "# Rules\nOne PR per pair of scenarios.\n" });
  const expected = [{ id: "size-rule", level: "ok", message: "AGENTS.md:2: One PR per pair of scenarios. (Calmer gives way to this rule)" }];
  assert.deepEqual(doctorChecks({ repoRoot: root, cwd: "/elsewhere", account }), expected);
  assert.deepEqual(doctorChecks({ repoRoot: null, cwd: root, account }), expected);
  assert.deepEqual(doctorChecks({ cwd: root, account: null }), expected);
});
