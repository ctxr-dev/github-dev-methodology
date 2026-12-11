import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/core-seams.mjs";
import { REPO_ROOT, tmpDir } from "./lib/tmp.mjs";

const PAGE = "tests/fixtures/live/exit-table.md";
const FIXTURES = "tests/fixtures/live/clients";
const GENERATOR_FILES = ["tests/tools/wave0/exit-table.mjs", "tests/tools/gate/cli.mjs", "tests/tools/gate/errors.mjs", "tests/repo-rules/lib/exit-table.mjs"];
const exitTableChecks = checks.filter((check) => /exit table/.test(check.name));

function rootCopy(t) {
  const root = tmpDir(t, "exit-table-");
  for (const path of [PAGE, FIXTURES, ...GENERATOR_FILES]) cpSync(join(REPO_ROOT, path), join(root, path), { recursive: true });
  return root;
}

async function problemsOf(root) {
  return (await Promise.all(exitTableChecks.map((check) => check.run(root)))).flat();
}

const rewritePage = (root, edit) => writeFileSync(join(root, PAGE), edit(readFileSync(join(root, PAGE), "utf8")));

function rewriteFixture(root, name, edit) {
  const file = join(root, FIXTURES, name);
  const value = JSON.parse(readFileSync(file, "utf8"));
  edit(value);
  writeFileSync(file, JSON.stringify(value, null, 2));
}

test("validate release finds the exit table current on this repository", async () => {
  assert.ok(exitTableChecks.length >= 2, "one check holds the adapters to the page and one holds the page to the fixtures");
  assert.deepEqual(await problemsOf(REPO_ROOT), []);
});

test("a page whose findings were emptied and whose recorded versions were rewritten is not what the generator writes", async (t) => {
  const root = rootCopy(t);
  rewritePage(root, (page) => page.replace(/## Findings that weaken what Gate 1 reviewed\n\n[\s\S]*?\n\n## Gaps/, "## Findings that weaken what Gate 1 reviewed\n\nNone.\n\n## Gaps").replace(/Recorded with: [^\n]*/, "Recorded with: claude 9.9.9 on 2026-01-01."));
  const problems = await problemsOf(root);
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], /tests\/fixtures\/live\/exit-table\.md differs from the generated page/);
  assert.ok(!problems[0].includes(root), problems[0]);
});

test("a measured fixture that moved while the page stayed is reported with the page and no adapter is blamed", async (t) => {
  const root = rootCopy(t);
  rewriteFixture(root, "omp-timing.json", (value) => {
    value.summary.p95Ms = { pre: 1, post: 1, sum: 2 };
  });
  const problems = await problemsOf(root);
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], /exit-table\.md differs from the generated page/);
});

test("a deleted page, a deleted fixture folder and a fixture that is not JSON are each a problem and never a throw", async (t) => {
  const noPage = rootCopy(t);
  rmSync(join(noPage, PAGE));
  assert.match((await problemsOf(noPage)).join("\n"), /differs from the generated page/);
  const noFixtures = rootCopy(t);
  rmSync(join(noFixtures, FIXTURES), { recursive: true });
  assert.match((await problemsOf(noFixtures)).join("\n"), /differs from the generated page/);
  const notJson = rootCopy(t);
  writeFileSync(join(notJson, FIXTURES, "claude-hooks.json"), "{");
  const problems = await problemsOf(notJson);
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], /tests\/fixtures\/live\/clients\/claude-hooks\.json is not valid JSON/);
});
