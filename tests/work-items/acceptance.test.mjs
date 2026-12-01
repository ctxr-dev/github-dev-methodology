import assert from "node:assert/strict";
import test from "node:test";
import { COMBINED, COMMANDS, scenarioBlock } from "./lib/bodies.mjs";
import { load } from "./lib/load.mjs";
import { growsLinearly } from "./lib/scaling.mjs";

const { validateAcceptance } = await load("core/acceptance/rules.mjs");
const { parseBody, sectionOf, BODY_CAP } = await load("core/acceptance/parse.mjs");

const ids = (result) => result.findings.filter((item) => item.severity === "fail").map((item) => item.id);
const withBlocks = (count) => `## Acceptance\n${Array.from({ length: count }, (_, index) => scenarioBlock(`S${index} case`)).join("")}### Scenario: Unchanged\n- WHEN \`npm test\` runs\n- THEN it SHALL CONTINUE TO exit 0\n- VERIFY: \`npm test\` -> green on base\n`;
const repro = (body) => `## Reproduction\nRun it.\n\n${body}`;

test("a valid combined issue has no failing finding", () => {
  assert.deepEqual(ids(validateAcceptance({ body: COMBINED })), []);
});

test("six scenarios fail the at-most-five rule with a one-line fix", () => {
  const result = validateAcceptance({ body: withBlocks(6) });
  assert.ok(ids(result).includes("AC003"));
  assert.ok(result.findings.every((item) => !item.fix.includes("\n")));
  assert.deepEqual(ids(validateAcceptance({ body: withBlocks(5) })), []);
});

test("no Unchanged scenario fails the exactly-one rule and two fail it too", () => {
  assert.ok(ids(validateAcceptance({ body: COMBINED.replace(/### Scenario: Unchanged[\s\S]*$/, "") })).includes("AC004"));
  assert.ok(ids(validateAcceptance({ body: `${COMBINED}### Scenario: Unchanged again\n- WHEN \`npm test\` runs\n- THEN it SHALL CONTINUE TO exit 0\n- VERIFY: \`npm test\` -> green on base\n` })).includes("AC004"));
});

test("a chore with the default form is satisfied by a list of commands", () => {
  assert.deepEqual(ids(validateAcceptance({ body: COMMANDS, kind: "chore" })), []);
  assert.ok(ids(validateAcceptance({ body: COMMANDS, kind: "feature" })).includes("AC003"));
});

test("a bug with a repro needs a red-on-base command and one without a repro needs scenarios", () => {
  assert.ok(ids(validateAcceptance({ body: repro(COMMANDS), kind: "bug" })).includes("AC005"));
  const body = repro(COMMANDS.replace("- [ ] UNCHANGED", "- [ ] `node --test tests/work-items/bug.test.mjs` -> red on base, green after\n- [ ] UNCHANGED"));
  assert.deepEqual(ids(validateAcceptance({ body, kind: "bug" })), []);
  assert.ok(ids(validateAcceptance({ body: COMBINED, kind: "bug" })).includes("AC005"));
});

test("command items must match the grammar, stay single and use an allowed runner", () => {
  const bad = "## Acceptance\n- [ ] `npm test && rm x` -> exit 0\n- [ ] `curl http://x` -> exit 0\n- [ ] run it\n- [ ] UNCHANGED: `npm test` -> exit 0\n";
  const found = ids(validateAcceptance({ body: bad, kind: "chore" }));
  for (const id of ["A1", "A2", "A3", "A4"]) assert.ok(found.includes(id), id);
});

test("a THEN without a literal, a missing VERIFY and a manual share above a third fail", () => {
  const manual = (name) => `### Scenario: ${name}\n- WHEN it renders\n- THEN it shows \`blue\`\n- VERIFY: manual(visual) check the colour\n`;
  const body = `## Acceptance\n### Scenario: Vague\n- WHEN it runs\n- THEN it works\n${manual("Looks")}${manual("Feels")}### Scenario: Unchanged\n- WHEN \`npm test\` runs\n- THEN it SHALL CONTINUE TO exit 0\n- VERIFY: \`npm test\` -> green on base\n`;
  const found = ids(validateAcceptance({ body }));
  for (const id of ["B3", "C1", "C4"]) assert.ok(found.includes(id), id);
});

test("the Unchanged scenario cannot be manual", () => {
  const body = COMBINED.replace("- VERIFY: `npm test` -> green on base", "- VERIFY: manual(judgement) looks the same");
  assert.ok(ids(validateAcceptance({ body })).includes("C4"));
});

test("a missing or empty Acceptance section fails and _No response_ counts as empty", () => {
  assert.deepEqual(ids(validateAcceptance({ body: "## Why\nx" })), ["AC001"]);
  assert.deepEqual(ids(validateAcceptance({ body: "## Acceptance\n_No response_\n" })), ["AC001"]);
});

test("an epic carries no acceptance and docs and lane 0 need no Unchanged", () => {
  assert.deepEqual(validateAcceptance({ body: "## Mission\nx", kind: "epic" }).findings, []);
  assert.deepEqual(ids(validateAcceptance({ body: "## Acceptance\n- [ ] `npm test` -> exit 0\n", kind: "docs" })), []);
  assert.deepEqual(ids(validateAcceptance({ body: "## Acceptance\n- [ ] `npm test` -> exit 0\n", kind: "chore", lane0: true })), []);
});

test("headings inside a code fence are ignored and scenario headings stay in Acceptance", () => {
  const parsed = parseBody("## Acceptance\n```\n## Fake\n```\n### Scenario: A\n- WHEN x\n### Notes\ntext\n");
  assert.deepEqual(parsed.sections.map((section) => section.key), ["acceptance", "notes"]);
  assert.equal(sectionOf(parsed, "acceptance").scenarios.length, 1);
});

test("a body over 64 KB fails with a plain message and long hostile lines parse in linear time", { timeout: 120_000 }, () => {
  const over = validateAcceptance({ body: "#".repeat(BODY_CAP + 1) });
  assert.equal(over.findings[0].id, "AC000");
  assert.match(over.findings[0].message, /longer than 64 KB/);
  const hostile = [(size) => `## ${"a".repeat(size)}`, (size) => "# ".repeat(size / 2), (size) => `## Acceptance\n${"`".repeat(size)}`, (size) => `##${"#".repeat(size)}`];
  for (const make of hostile) {
    const work = (size) => {
      const body = make(size);
      parseBody(body);
      validateAcceptance({ body });
    };
    work(60000);
    assert.ok(growsLinearly(work, 10000), make.toString());
  }
});
