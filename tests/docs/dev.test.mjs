import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { adrProblems, devPageProblems, portsProblems } from "./lib/dev.mjs";
import { DEV_PAGES, FIXTURES, adrPages, readText } from "./lib/files.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

for (const path of DEV_PAGES) {
  test(`${path} raises no problem`, () => {
    assert.deepEqual(devPageProblems(path, readText(ROOT, path), ROOT), []);
  });
}

test("the decision records raise no problem", () => {
  assert.deepEqual(adrProblems(ROOT), []);
});

test("a ports page that describes a port allocator fails", () => {
  const grown = `${readText(ROOT, "docs/dev/ports.md")}\nCalmer allocates a port to each worktree from a pool.\n`;
  assert.ok(portsProblems(grown, ROOT).some((problem) => problem.includes("port allocator")));
});

test("a ports page that grew far beyond a tip fails", () => {
  const grown = `${readText(ROOT, "docs/dev/ports.md")}${"More about ports.\n".repeat(30)}`;
  assert.ok(portsProblems(grown, ROOT).some((problem) => problem.includes("lines")));
});

test("an architecture page without the module rule fails", () => {
  const text = readText(ROOT, "docs/dev/architecture.md").replaceAll("never imports", "may import");
  assert.ok(devPageProblems("docs/dev/architecture.md", text, ROOT).length > 0);
});

test("a release runbook with the steps out of order fails and one with a missing step is named", () => {
  const text = readText(ROOT, "docs/dev/release.md");
  const swapped = text.replace("publish.yml", "TEMP").replace("release.yml", "publish.yml").replace("TEMP", "release.yml");
  assert.ok(devPageProblems("docs/dev/release.md", swapped, ROOT).some((problem) => problem.includes("wrong order")));
  assert.ok(devPageProblems("docs/dev/release.md", text.replaceAll("Verify the published package", "x"), ROOT).some((problem) => problem.includes("Verify the published package")));
});

test("a decision record without a Consequences heading fails and too few records fail", () => {
  const root = mkdtempSync(join(tmpdir(), "calmer-adr-"));
  mkdirSync(join(root, FIXTURES), { recursive: true });
  mkdirSync(join(root, "docs/dev/adr"), { recursive: true });
  writeFileSync(join(root, FIXTURES, "dev.json"), readText(ROOT, `${FIXTURES}/dev.json`));
  writeFileSync(join(root, "docs/dev/adr/0001-x.md"), "# One\n\n## Status\n\n## Context\n\n## Decision\n");
  const problems = adrProblems(root);
  assert.ok(problems.some((problem) => problem.includes("at least 3")));
  assert.ok(problems.some((problem) => problem.includes('no "Consequences" heading')));
  assert.ok(adrPages(ROOT).length >= 3);
});
