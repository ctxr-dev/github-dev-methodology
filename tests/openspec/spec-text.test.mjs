import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blocksOfKinds, decisionLines, parseSpecText, renameLine, requirementBlocks, requirementEntries,
} from "../tools/openspec/lib/spec-text.mjs";

const DELTA = [
  "## Purpose",
  "Why this capability exists, written down.",
  "",
  "## ADDED Requirements",
  "",
  "### Requirement: First thing",
  "The system SHALL do the first thing.",
  "**Decisions**: D001, D002",
  "",
  "#### Scenario: Happy path",
  "- **GIVEN** a state",
  "- **WHEN** it runs",
  "- **THEN** it works",
  "",
  "#### Scenario: Edge ####",
  "- **GIVEN** an edge",
  "",
  "### Requirement: Second thing",
  "The system SHALL do the second thing.",
  "",
  "## MODIFIED Requirements",
  "### Requirement: Old thing",
  "The system SHALL change.",
  "**Decisions**: D003",
].join("\n");

test("parseSpecText finds every level-2 section with its kind and line range", () => {
  const doc = parseSpecText(DELTA);
  assert.deepEqual(doc.sections.map((s) => [s.title, s.kind, s.titleIndex]), [
    ["Purpose", "purpose", 0],
    ["ADDED Requirements", "added", 3],
    ["MODIFIED Requirements", "modified", 20],
  ]);
  assert.equal(doc.preambleEnd, 0);
  assert.equal(doc.sections[1].start, 4);
  assert.equal(doc.sections[1].end, 20);
});

test("parseSpecText ignores headers inside code fences and reads kinds case-insensitively", () => {
  const doc = parseSpecText([
    "```md",
    "## ADDED Requirements",
    "```",
    "## added requirements",
    "~~~",
    "## REMOVED Requirements",
    "~~~",
    "## Requirements",
    "## Something else",
  ].join("\n"));
  assert.deepEqual(doc.sections.map((s) => s.kind), ["added", "requirements", "other"]);
  assert.equal(doc.preambleEnd, 3);
});

test("parseSpecText strips a BOM and reads CRLF text", () => {
  const doc = parseSpecText("\uFEFF## ADDED Requirements\r\n\r\n### Requirement: A\r\nSHALL.\r\n");
  assert.equal(doc.sections.length, 1);
  assert.equal(requirementBlocks(doc, doc.sections[0]).blocks[0].name, "A");
});

test("requirementBlocks splits a section into blocks with scenarios", () => {
  const doc = parseSpecText(DELTA);
  const { leadEnd, blocks } = requirementBlocks(doc, doc.sections[1]);
  assert.equal(leadEnd, 5);
  assert.deepEqual(blocks.map((b) => b.name), ["First thing", "Second thing"]);
  assert.deepEqual(blocks[0].scenarios.map((s) => s.name), ["Happy path", "Edge"]);
  assert.equal(blocks[0].headerIndex, 5);
  assert.equal(blocks[0].textEnd, 9);
  assert.equal(blocks[0].scenarios[0].end, 14);
  assert.equal(blocks[1].scenarios.length, 0);
});

test("requirementBlocks accepts the header spellings that OpenSpec accepts and skips fenced ones", () => {
  const doc = parseSpecText([
    "## ADDED Requirements",
    "###Requirement: No space",
    "### requirement: lower case ###",
    "```",
    "### Requirement: Fenced",
    "```",
    "### Not a requirement",
  ].join("\n"));
  const { blocks } = requirementBlocks(doc, doc.sections[0]);
  assert.deepEqual(blocks.map((b) => b.name), ["No space", "lower case"]);
});

test("requirementBlocks reports a lead region before the first block", () => {
  const doc = parseSpecText("## ADDED Requirements\nstray text\n### Requirement: A\nSHALL.\n");
  const { leadEnd } = requirementBlocks(doc, doc.sections[0]);
  assert.equal(leadEnd, 2);
  assert.equal(doc.lines[1], "stray text");
});

test("decisionLines reads the IDs of a Decisions line in the requirement text only", () => {
  const doc = parseSpecText([
    "## ADDED Requirements",
    "### Requirement: A",
    "The system SHALL.",
    "**Decisions**: D001, D002 D003;D004",
    "```",
    "**Decisions**: D999",
    "```",
    "#### Scenario: S",
    "**Decisions**: D888",
    "- **GIVEN** x",
  ].join("\n"));
  const [block] = requirementBlocks(doc, doc.sections[0]).blocks;
  assert.deepEqual(decisionLines(doc, block), [{ line: 4, ids: ["D001", "D002", "D003", "D004"] }]);
});

test("decisionLines returns an empty id list for an empty Decisions line", () => {
  const doc = parseSpecText("## ADDED Requirements\n### Requirement: A\n**Decisions**:\n");
  const [block] = requirementBlocks(doc, doc.sections[0]).blocks;
  assert.deepEqual(decisionLines(doc, block), [{ line: 3, ids: [] }]);
});

test("blocksOfKinds flattens the blocks of the chosen section kinds", () => {
  const doc = parseSpecText(DELTA);
  const found = blocksOfKinds(doc, ["added", "modified"]);
  assert.deepEqual(found.map((f) => [f.kind, f.block.name]), [
    ["added", "First thing"], ["added", "Second thing"], ["modified", "Old thing"],
  ]);
});

test("requirementEntries lists every requirement name of every section kind with its line", () => {
  const doc = parseSpecText([
    "## ADDED Requirements",
    "### Requirement: Added one",
    "## MODIFIED Requirements",
    "### Requirement: Changed one",
    "## REMOVED Requirements",
    "### Requirement: Header form",
    "**Reason**: gone",
    "- ### Requirement: Bullet form",
    "- `### Requirement: Quoted bullet`",
    "```",
    "- ### Requirement: Fenced",
    "```",
    "## RENAMED Requirements",
    "- FROM: `### Requirement: Old name`",
    "- TO: `### Requirement: New name`",
    "## Requirements",
    "### Requirement: Main one",
    "## Purpose",
    "### Requirement: Not in a requirement section",
  ].join("\n"));
  assert.deepEqual(requirementEntries(doc), [
    { name: "Added one", line: 2, kind: "added" },
    { name: "Changed one", line: 4, kind: "modified" },
    { name: "Header form", line: 6, kind: "removed" },
    { name: "Bullet form", line: 8, kind: "removed" },
    { name: "Quoted bullet", line: 9, kind: "removed" },
    { name: "Old name", line: 14, kind: "renamed-from" },
    { name: "New name", line: 15, kind: "renamed-to" },
    { name: "Main one", line: 17, kind: "requirements" },
  ]);
});

test("renameLine matches FROM and TO lines in every bullet style", () => {
  assert.equal(renameLine("- FROM: `### Requirement: Old`"), true);
  assert.equal(renameLine("* TO: `### Requirement: New`"), true);
  assert.equal(renameLine("FROM: ### Requirement: Old"), true);
  assert.equal(renameLine("Rename Old to New"), false);
  assert.equal(renameLine(""), false);
});
