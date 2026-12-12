import assert from "node:assert/strict";
import { test } from "node:test";
import { check, name } from "../tools/openspec/guards/ledger.mjs";
import { loadLedger } from "../tools/openspec/lib/ledger.mjs";
import {
  archivedDeltaPath, deltaPath, deltaText, ledgerFiles, ledgerRow, mainSpecPath, mainSpecText, PURPOSE, requirementText,
} from "./spec-fixtures.mjs";
import { makeTree } from "./tree-fixtures.mjs";

const POINTER = "the metrics store waits for v2.1";

const ROWS = [
  { id: "D001", status: "active" },
  { id: "D002", status: "plan-reading" },
  { id: "D003", status: "history", by: ["D001"] },
  { id: "D004", status: "deferred", pointer: POINTER },
];

const citing = (...ids) => ({
  [mainSpecPath("process/guards-text")]: mainSpecText([requirementText("Cites", { decisions: ids })]),
});

function tree(t, rows = ROWS, extra = citing("D001")) {
  return makeTree(t, { ...ledgerFiles(rows), ...extra });
}

const findingsOf = (root) => check({ root });

test("the guard is named ledger", () => {
  assert.equal(name, "ledger");
});

test("a consistent ledger passes: active cited, plan-reading uncited, history superseded, deferred pointed", async (t) => {
  assert.deepEqual(await findingsOf(tree(t)), []);
});

test("a Decisions ID that is not in the ledger fails and names the place", async (t) => {
  const findings = await findingsOf(tree(t, ROWS, citing("D001", "D999")));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^openspec\/specs\/process\/guards-text\/spec\.md:\d+: \*\*Decisions\*\* cites D999, which is not in the ledger$/);
});

test("a malformed token on a Decisions line fails as an unknown ID", async (t) => {
  const findings = await findingsOf(tree(t, ROWS, citing("D001", "D1")));
  assert.match(findings.join("\n"), /cites D1, which is not in the ledger/);
});

test("a duplicate ID fails and names both rows", async (t) => {
  const rows = [...ROWS, { id: "D001", status: "active" }];
  const findings = await findingsOf(tree(t, rows));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /D001 is defined twice: docs\/decisions\/process\.md:\d+ and docs\/decisions\/process\.md:\d+/);
});

test("a duplicate ID across two ledger files fails", async (t) => {
  const files = { ...ledgerFiles(ROWS), "docs/decisions/other.md": `## Other\n\n${ledgerRow({ id: "D001" })}` };
  const findings = await findingsOf(makeTree(t, { ...files, ...citing("D001") }));
  assert.match(findings.join("\n"), /D001 is defined twice: docs\/decisions\/other\.md:\d+ and docs\/decisions\/process\.md:\d+/);
});

test("an active ID that no requirement cites fails", async (t) => {
  const findings = await findingsOf(tree(t, [...ROWS, { id: "D005", status: "active" }]));
  assert.deepEqual(findings.map((f) => f.replace(/:\d+:/, ":N:")), ["docs/decisions/process.md:N: D005 is active and no requirement cites it"]);
});

test("a plan-reading row that no requirement cites passes, and one that is cited passes too", async (t) => {
  assert.deepEqual(await findingsOf(tree(t, ROWS, citing("D001", "D002"))), []);
  assert.deepEqual(await findingsOf(tree(t, ROWS, citing("D001"))), []);
});

test("a history row needs a superseding ID that is in the ledger", async (t) => {
  const none = await findingsOf(tree(t, [...ROWS.slice(0, 2), { id: "D003", status: "history" }, ROWS[3]]));
  assert.equal(none.length, 1);
  assert.match(none[0], /D003 is history and has no superseding ID/);
  const unknown = await findingsOf(tree(t, [...ROWS.slice(0, 2), { id: "D003", status: "history", by: ["D777"] }, ROWS[3]]));
  assert.equal(unknown.length, 1);
  assert.match(unknown[0], /D003 is superseded by D777, which is not in the ledger/);
});

test("a cited history row passes even without a superseding ID, as the third clause of the plan says", async (t) => {
  const rows = [ROWS[0], { id: "D003", status: "history" }];
  assert.deepEqual(await findingsOf(tree(t, rows, citing("D001", "D003"))), []);
});

test("a deferred ID that a requirement cites fails", async (t) => {
  const findings = await findingsOf(tree(t, ROWS, citing("D001", "D004")));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^openspec\/specs\/process\/guards-text\/spec\.md:\d+: D004 is deferred and this requirement cites it$/);
});

test("a deferred row needs a v2.1 pointer line with text", async (t) => {
  const missing = await findingsOf(tree(t, [...ROWS.slice(0, 3), { id: "D004", status: "deferred" }]));
  assert.equal(missing.length, 1);
  assert.match(missing[0], /D004 is deferred and has no "\*\*v2\.1 \(§17\):\*\*" line with a clause/);
  const empty = await findingsOf(tree(t, [...ROWS.slice(0, 3), { id: "D004", status: "deferred", pointer: "  " }]));
  assert.match(empty.join("\n"), /D004 is deferred and has no/);
});

test("a row-shaped line that does not match the row format fails", async (t) => {
  const files = ledgerFiles(ROWS);
  files["docs/decisions/process.md"] += "- **D010** `activ` a typo in the status\n- **D011** `active`no space after the status\n";
  const findings = await findingsOf(makeTree(t, { ...files, ...citing("D001") }));
  assert.equal(findings.length, 2);
  assert.match(findings[0], /docs\/decisions\/process\.md:\d+: not a ledger row: - \*\*D010\*\* `activ`/);
});

test("a missing ledger fails instead of passing", async (t) => {
  const findings = await findingsOf(makeTree(t, citing("D001")));
  assert.match(findings.join("\n"), /no ledger rows found/);
});

test("a requirement in an active change counts as a citation, an archived one does not", async (t) => {
  const active = { [deltaPath("alpha", "area/cap")]: deltaText({ purpose: PURPOSE, added: [requirementText("Active", { decisions: ["D001"] })] }) };
  assert.deepEqual(await findingsOf(tree(t, ROWS.slice(0, 1), active)), []);
  const archived = { [archivedDeltaPath("old", "area/cap")]: deltaText({ purpose: PURPOSE, added: [requirementText("Old", { decisions: ["D001"] })] }) };
  const findings = await findingsOf(tree(t, ROWS.slice(0, 1), archived));
  assert.match(findings.join("\n"), /D001 is active and no requirement cites it/);
});

test("a MODIFIED block in an active change counts as a citation", async (t) => {
  const modified = { [deltaPath("alpha", "area/cap")]: deltaText({ modified: [requirementText("Changed", { decisions: ["D001"] })] }) };
  assert.deepEqual(await findingsOf(tree(t, ROWS.slice(0, 1), modified)), []);
});

test("a Decisions line in a code fence or after the first scenario is no citation", async (t) => {
  const fenced = mainSpecText(["### Requirement: Fenced\nThe system SHALL.\n```\n**Decisions**: D001\n```\n"]);
  const late = mainSpecText(["### Requirement: Late\nThe system SHALL.\n\n#### Scenario: S\n**Decisions**: D001\n- **GIVEN** a\n"]);
  for (const text of [fenced, late]) {
    const findings = await findingsOf(tree(t, ROWS.slice(0, 1), { [mainSpecPath("process/guards-text")]: text }));
    assert.match(findings.join("\n"), /D001 is active and no requirement cites it/);
  }
});

test("every Decisions line of a requirement counts", async (t) => {
  const text = mainSpecText(["### Requirement: Two lines\nThe system SHALL.\n**Decisions**: D001\n**Decisions**: D002\n"]);
  const rows = [{ id: "D001", status: "active" }, { id: "D002", status: "active" }];
  assert.deepEqual(await findingsOf(tree(t, rows, { [mainSpecPath("process/guards-text")]: text })), []);
});

test("the change option does not narrow the check", async (t) => {
  const root = tree(t, [...ROWS, { id: "D005", status: "active" }]);
  assert.equal((await check({ root, change: "alpha" })).length, 1);
});

test("loadLedger reads the index and every direct child of docs/decisions, never the history folder", (t) => {
  const root = makeTree(t, {
    "docs/decisions.md": ledgerRow({ id: "D001" }),
    "docs/decisions/locks.md": `## Locks\n\n${ledgerRow({ id: "D002" })}`,
    "docs/decisions/locks-2.md": ledgerRow({ id: "D003" }),
    "docs/decisions/history/settled.md": ledgerRow({ id: "D004" }),
    "docs/decisions/notes.txt": ledgerRow({ id: "D005" }),
  });
  const { rows, problems } = loadLedger(root);
  assert.deepEqual([...rows.keys()].sort(), ["D001", "D002", "D003"]);
  assert.deepEqual(problems, []);
});

test("loadLedger parses the status, the superseding IDs and the v2.1 clause of a row", (t) => {
  const root = makeTree(t, {
    ...ledgerFiles([
      { id: "D010", status: "history", by: ["D011", "D012"] },
      { id: "D011", status: "deferred", pointer: POINTER },
      { id: "D012", status: "plan-reading" },
    ]),
  });
  const { rows } = loadLedger(root);
  assert.deepEqual(rows.get("D010").supersededBy, ["D011", "D012"]);
  assert.equal(rows.get("D011").status, "deferred");
  assert.equal(rows.get("D011").pointer, POINTER);
  assert.equal(rows.get("D012").pointer, undefined);
  assert.equal(rows.get("D010").file, "docs/decisions/process.md");
  assert.equal(rows.get("D010").line, 3);
});

test("loadLedger ignores row-shaped lines in code fences and in indented continuation lines", (t) => {
  const root = makeTree(t, {
    "docs/decisions/a.md": [
      "```md",
      "- **D090** `active` an example in a fence",
      "```",
      ledgerRow({ id: "D091" }).trimEnd(),
      "  - **D092** `active` a nested bullet that is no row",
      "",
    ].join("\n"),
  });
  const { rows, problems } = loadLedger(root);
  assert.deepEqual([...rows.keys()], ["D091"]);
  assert.deepEqual(problems, []);
});

test("loadLedger stops a row at the next heading and reads the pointer only inside its own row", (t) => {
  const root = makeTree(t, {
    "docs/decisions/a.md": [
      "- **D020** `deferred` no pointer here",
      "",
      "## Next heading",
      "  - **v2.1 (§17):** belongs to no row",
      "- **D021** `deferred` has one",
      "  - **v2.1 (§17):** the clause",
      "",
    ].join("\n"),
  });
  const { rows } = loadLedger(root);
  assert.equal(rows.get("D020").pointer, undefined);
  assert.equal(rows.get("D021").pointer, "the clause");
});

test("loadLedger reads CRLF text and a BOM", (t) => {
  const root = makeTree(t, { "docs/decisions/a.md": `\uFEFF- **D030** \`active\` text\r\n  - source\r\n` });
  assert.deepEqual([...loadLedger(root).rows.keys()], ["D030"]);
});

test("loadLedger returns no rows for a tree without a ledger", (t) => {
  assert.deepEqual(loadLedger(makeTree(t)), { rows: new Map(), problems: [] });
});

test("a table row with swapped Active and History counts fails and names both", async (t) => {
  const rows = [
    { id: "D001", status: "active" },
    { id: "D002", status: "active" },
    { id: "D003", status: "history", by: ["D001"] },
  ];
  const files = ledgerFiles(rows);
  files["docs/decisions.md"] = files["docs/decisions.md"].replace(
    "|process|[process.md](decisions/process.md)|D001 to D003|3|2|1|0|0|",
    "|process|[process.md](decisions/process.md)|D001 to D003|3|1|2|0|0|",
  );
  const findings = await findingsOf(makeTree(t, { ...files, ...citing("D001", "D002") }));
  assert.equal(findings.length, 2);
  assert.match(findings.join("\n"), /docs\/decisions\.md table: docs\/decisions\/process\.md Active says 1, the ledger has 2/);
  assert.match(findings.join("\n"), /docs\/decisions\.md table: docs\/decisions\/process\.md History says 2, the ledger has 1/);
});

test("a header total that disagrees with the ledger fails", async (t) => {
  const files = ledgerFiles(ROWS);
  files["docs/decisions.md"] = files["docs/decisions.md"].replace(
    "The ledger holds 4 rows: 3 decisions (1 active, 1 history, 1 deferred) and 1 plan readings.",
    "The ledger holds 4 rows: 3 decisions (2 active, 1 history, 1 deferred) and 1 plan readings.",
  );
  const findings = await findingsOf(tree(t, ROWS, { ...citing("D001"), "docs/decisions.md": files["docs/decisions.md"] }));
  assert.match(findings.join("\n"), /docs\/decisions\.md header: says 2 active, the ledger has 1/);
});

test("the table has no row for a ledger file fails", async (t) => {
  const files = ledgerFiles(ROWS);
  files["docs/decisions.md"] = [
    "# Decisions", "",
    "The ledger holds 4 rows: 3 decisions (1 active, 1 history, 1 deferred) and 1 plan readings.", "",
    "|Area|File|ID range|Rows|Active|History|Deferred|Readings|",
    "|---|---|---|---|---|---|---|---|",
    "",
  ].join("\n");
  const findings = await findingsOf(makeTree(t, { ...files, ...citing("D001") }));
  assert.match(findings.join("\n"), /docs\/decisions\.md table: has no row for docs\/decisions\/process\.md/);
});

test("the table lists a file that has no ledger rows fails", async (t) => {
  const files = ledgerFiles(ROWS);
  files["docs/decisions.md"] += "|other|[other.md](decisions/other.md)|D900 to D901|2|2|0|0|0|\n";
  const root = makeTree(t, { ...files, ...citing("D001") });
  const findings = await findingsOf(root).catch((error) => [`threw: ${error.message}`]);
  assert.match(findings.join("\n"), /docs\/decisions\.md table: lists docs\/decisions\/other\.md, which has no ledger rows/);
});
