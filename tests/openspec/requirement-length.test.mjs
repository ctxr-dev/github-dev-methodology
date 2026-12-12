import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../tools/openspec/guards/ledger.mjs";
import { deltaPath, deltaText, ledgerFiles, mainSpecPath, mainSpecText, requirementText } from "./spec-fixtures.mjs";
import { makeTree } from "./tree-fixtures.mjs";

const LIMIT = 500;
const bodyOf = (length) => `The system SHALL ${"x".repeat(length - "The system SHALL ".length)}`;
const rows = ledgerFiles([{ id: "D001", status: "active" }]);
const longDecisions = Array.from({ length: 60 }, (_, index) => `D${String(index + 1).padStart(3, "0")}`);

const treeWith = (t, extra) => makeTree(t, { ...rows, ...extra });
const lengthFindings = async (root) => (await check({ root })).filter((finding) => finding.includes("characters"));

test("a requirement of exactly 500 characters passes and one of 501 fails and names its place", async (t) => {
  const delta = (length) => ({
    [deltaPath("alpha", "process/guards-text")]: deltaText({ added: [requirementText("Edge", { body: bodyOf(length) })] }),
  });
  assert.deepEqual(await lengthFindings(treeWith(t, delta(LIMIT))), []);
  const findings = await lengthFindings(treeWith(t, delta(LIMIT + 1)));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^openspec\/changes\/alpha\/specs\/process\/guards-text\/spec\.md:\d+: requirement "Edge" is 501 characters without its \*\*Decisions\*\* line; the limit is 500$/);
});

test("the Decisions line does not count, so a long list of IDs beside a 500-character text passes", async (t) => {
  const extra = {
    [deltaPath("alpha", "process/guards-text")]: deltaText({
      modified: [requirementText("Cites many", { body: bodyOf(LIMIT), decisions: longDecisions })],
    }),
  };
  assert.deepEqual(await lengthFindings(treeWith(t, extra)), []);
});

test("a MODIFIED requirement and a main spec requirement are measured too", async (t) => {
  const extra = {
    [deltaPath("alpha", "process/guards-text")]: deltaText({ modified: [requirementText("Modified", { body: bodyOf(LIMIT + 5) })] }),
    [mainSpecPath("process/guards-text")]: mainSpecText([requirementText("Main", { body: bodyOf(LIMIT + 9) })]),
  };
  const findings = await lengthFindings(treeWith(t, extra));
  assert.equal(findings.length, 2);
  assert.match(findings.join("\n"), /requirement "Modified" is 505 characters/);
  assert.match(findings.join("\n"), /requirement "Main" is 509 characters/);
});

test("the text of a second paragraph counts, the scenarios do not", async (t) => {
  const body = `${bodyOf(300)}\n\n${bodyOf(300)}`;
  const extra = { [deltaPath("alpha", "process/guards-text")]: deltaText({ added: [requirementText("Two paragraphs", { body })] }) };
  const findings = await lengthFindings(treeWith(t, extra));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /is 602 characters/);
});

test("a long scenario beside a short requirement passes", async (t) => {
  const long = requirementText("Short", { body: bodyOf(100) }).replace("- **THEN** it holds", `- **THEN** ${"y".repeat(900)}`);
  const extra = { [deltaPath("alpha", "process/guards-text")]: deltaText({ added: [long] }) };
  assert.deepEqual(await lengthFindings(treeWith(t, extra)), []);
});

test("an archived change is not measured", async (t) => {
  const extra = {
    "openspec/changes/archive/2026-11-30-old/specs/process/guards-text/spec.md": deltaText({ added: [requirementText("Old", { body: bodyOf(900) })] }),
  };
  assert.deepEqual(await lengthFindings(treeWith(t, extra)), []);
});
