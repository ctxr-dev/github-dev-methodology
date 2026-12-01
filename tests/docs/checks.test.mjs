import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/docs-readme.mjs";
import { docsChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/docs-readme.mjs";
import { citedProblems, productFormsFor } from "./lib/cited.mjs";
import { FIXTURES } from "./lib/files.mjs";
import { docProblems, tagProblems } from "./lib/problems.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

function rootWith({ tag, version }) {
  const root = mkdtempSync(join(tmpdir(), "calmer-docs-"));
  mkdirSync(join(root, FIXTURES), { recursive: true });
  writeFileSync(join(root, FIXTURES, "clients.json"), JSON.stringify({ tag, clients: { claude: { install: [`claude plugin marketplace add x#${tag}`] } } }));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "@ctxr/calmer", version }));
  return root;
}

test("every doc of this repository passes the docs guard", () => {
  assert.deepEqual(docProblems(ROOT), []);
});

test("a doc that cites a command that the CLI does not have is named with the command", () => {
  const problems = citedProblems([{ path: "docs/x.md", text: "Run `calmer frobnicate`." }], ROOT, productFormsFor(ROOT));
  assert.deepEqual(problems, ["docs/x.md cites calmer frobnicate, which is not a command"]);
});

test("a doc that cites a path that does not exist is named with the path", () => {
  const problems = citedProblems([{ path: "docs/x.md", text: "See `docs/dev/nothing-here.md`." }], ROOT, productFormsFor(ROOT));
  assert.deepEqual(problems, ["docs/x.md cites docs/dev/nothing-here.md, which does not exist"]);
});

test("docs that install from a tag older than the package version fail", () => {
  assert.deepEqual(tagProblems(rootWith({ tag: "v2.0.0", version: "1.0.1" })), []);
  assert.deepEqual(tagProblems(rootWith({ tag: "v2.0.0", version: "2.0.0" })), []);
  assert.deepEqual(tagProblems(rootWith({ tag: "v2.0.0", version: "2.0.1" })), ["the docs install from v2.0.0, which is older than the package version 2.0.1"]);
});

test("the doctor check is quiet when ps and the account are there", () => {
  const lines = docsChecks({ account: "/home/x", env: { PATH: "" }, exists: () => true, findPs: () => ({ path: "/bin/ps" }) });
  assert.deepEqual(lines.map((line) => line.level), ["ok", "ok"]);
});

test("the doctor check names a missing ps program", () => {
  const lines = docsChecks({ account: "/home/x", env: { PATH: "" }, exists: () => true, findPs: () => null });
  assert.equal(lines[0].level, "warn");
  assert.match(lines[0].message, /ps program/);
});

test("the doctor check names an account with no entry or no home folder", () => {
  const noEntry = docsChecks({ account: null, env: { PATH: "" }, exists: () => true, findPs: () => ({ path: "/bin/ps" }) });
  const noFolder = docsChecks({ account: "/home/x", env: { PATH: "" }, exists: () => false, findPs: () => ({ path: "/bin/ps" }) });
  for (const lines of [noEntry, noFolder]) {
    assert.equal(lines[1].level, "warn");
    assert.match(lines[1].message, /account database/);
  }
});

test("the release check passes on this repository and names a root without the guard", async () => {
  assert.deepEqual(await checks[0].run(ROOT), []);
  const problems = await checks[0].run(mkdtempSync(join(tmpdir(), "calmer-empty-")));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /tests\/docs\/lib\/problems\.mjs is missing/);
});
