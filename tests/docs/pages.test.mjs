import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CLIENTS, loadDocs, readText } from "./lib/files.mjs";
import { pageProblems } from "./lib/pages.mjs";
import { capProblems } from "./lib/problems.mjs";
import { pageRules } from "./lib/readme.mjs";
import { homeTreeBlock } from "./lib/writes.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

for (const client of CLIENTS) {
  const text = readText(ROOT, `docs/install/${client}.md`);

  test(`the ${client} page raises no problem`, () => {
    assert.deepEqual(pageProblems(client, text, ROOT), []);
  });

  test(`the ${client} page without the NFS line fails`, () => {
    const problems = pageProblems(client, text.replace(/Keep your Calmer home folder/g, "Keep your files"), ROOT);
    assert.ok(problems.some((problem) => problem.includes("home-on-a-local-disk")), problems.join("\n"));
  });

  test(`the ${client} page without the ps line fails`, () => {
    const problems = pageProblems(client, text.replace("needs the `ps` program", "needs a program"), ROOT);
    assert.ok(problems.some((problem) => problem.includes("`ps` program")), problems.join("\n"));
  });

  test(`the ${client} page without the home tree fails`, () => {
    const problems = pageProblems(client, text.replace(homeTreeBlock(), ""), ROOT);
    assert.ok(problems.some((problem) => problem.includes("home tree")), problems.join("\n"));
  });

  test(`the ${client} page without the switches and their limit fails`, () => {
    const problems = pageProblems(client, text.replace(/detaches itself/g, "does something"), ROOT);
    assert.ok(problems.some((problem) => problem.includes("detaches itself")), problems.join("\n"));
  });

  test(`the ${client} page that says cleanup removes the pins, or that init asks the questions in the terminal, fails`, () => {
    const pins = text.replace("It never removes the pins under", "It removes the pins under");
    assert.ok(pageProblems(client, pins, ROOT).some((problem) => problem.includes("cleanup-removes-the-pins-or-a-fresh-lease")));
    const asks = text.replace("it asks for your yes where it needs one", "Calmer asks short questions");
    assert.ok(pageProblems(client, asks, ROOT).some((problem) => problem.includes("terminal-init-asks-the-settings-questions")));
  });
}

test("the OMP page without the npm fallback line fails", () => {
  const text = readText(ROOT, "docs/install/omp.md").replace(pageRules(ROOT).omp.fallback, "does something else");
  assert.ok(pageProblems("omp", text, ROOT).some((problem) => problem.includes("fallback") || problem.includes("npm registry")));
});

test("the Codex page without the pinned auto-update setting fails", () => {
  const text = readText(ROOT, "docs/install/codex.md").replaceAll("auto_update = false", "");
  assert.ok(pageProblems("codex", text, ROOT).some((problem) => problem.includes("auto_update")));
});

test("the Codex page with the marketplace removed after re-adding it fails", () => {
  const text = readText(ROOT, "docs/install/codex.md").replace(
    "codex plugin marketplace remove calmer\ncodex plugin marketplace add ctxr-dev/calmer --ref <new-tag>",
    "codex plugin marketplace add ctxr-dev/calmer --ref <new-tag>\ncodex plugin marketplace remove calmer",
  );
  const problems = pageProblems("codex", text, ROOT);
  assert.ok(problems.some((problem) => problem.includes("wrong order")), problems.join("\n"));
});

test("an install page of 301 lines fails the cap and is named", () => {
  const lines = (count) => Array.from({ length: count }, () => "line").join("\n");
  assert.deepEqual(capProblems([{ path: "docs/install/claude.md", text: lines(301) }]), ["docs/install/claude.md has 301 lines; the cap is 300"]);
  assert.deepEqual(capProblems([{ path: "docs/install/claude.md", text: lines(300) }]), []);
});

test("the README, the install pages and the developer pages stay under the cap", () => {
  assert.deepEqual(capProblems(loadDocs(ROOT)), []);
});
