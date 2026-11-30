import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, name } from "../tools/openspec/coverage.mjs";
import {
  archivedDeltaPath, deltaPath, deltaText, ledgerFiles, mainSpecPath, mainSpecText, PURPOSE, requirementText,
} from "./spec-fixtures.mjs";
import { makeTree } from "./tree-fixtures.mjs";

const SCRIPT = fileURLToPath(new URL("../tools/openspec/coverage.mjs", import.meta.url));

const LEDGER = ledgerFiles([
  { id: "D001" },
  { id: "D002", status: "history", by: ["D001"] },
  { id: "D003", status: "history" },
  { id: "D004", status: "deferred", pointer: "§17: the second tracker" },
  { id: "D005", status: "plan-reading", text: "A reading." },
]);

const SPECS = {
  [mainSpecPath("core/ports")]: mainSpecText([requirementText("Ports are narrow")]),
  [deltaPath("alpha", "core/other")]: deltaText({ purpose: PURPOSE, added: [requirementText("Other rule")] }),
};

const unitsFile = (units) => JSON.stringify({ section: "§6", units });
const coverageFile = (mappings) => JSON.stringify({ mappings });

const UNITS = [
  { id: "u1", text: "- The ports are narrow." },
  { id: "u2", text: "- An old rule." },
  { id: "u3", text: "- A v2.1 item." },
];

const MAPPINGS = [
  { unit: "u1", requirements: ["Ports are narrow", "Other rule"], decisions: ["D001"] },
  { unit: "u2", history: ["D002"] },
  { unit: "u3", deferred: ["D004"] },
];

const TREE = {
  ...LEDGER,
  ...SPECS,
  "openspec/plan-units/s06.json": unitsFile(UNITS),
  "openspec/coverage/alpha.json": coverageFile(MAPPINGS),
};

const run = (t, files = {}) => check({ root: makeTree(t, { ...TREE, ...files }) });
const withUnits = (units) => ({ "openspec/plan-units/s06.json": unitsFile(units) });
const withMappings = (mappings) => ({ "openspec/coverage/alpha.json": coverageFile(mappings) });

test("the check is named coverage", () => {
  assert.equal(name, "coverage");
});

test("a tree where every unit is mapped passes", async (t) => {
  assert.deepEqual(await run(t), []);
});

test("a unit that no coverage file maps fails and names its file", async (t) => {
  const findings = await run(t, withUnits([...UNITS, { id: "u9", text: "- Forgotten." }]));
  assert.deepEqual(findings, ["openspec/plan-units/s06.json: unit u9 is not mapped in openspec/coverage"]);
});

test("an Implements line makes no unit, in any of its forms", async (t) => {
  const lines = ["- **Implements:** Decision A; Decision B", "Implements: Decision A", "- Implements: Decision A", "**Implements**: Decision A", "  * Implements: A"];
  const units = [...UNITS, ...lines.map((text, index) => ({ id: `impl${index}`, text }))];
  assert.deepEqual(await run(t, withUnits(units)), []);
});

test("a line that merely mentions Implements is still a unit", async (t) => {
  const findings = await run(t, withUnits([...UNITS, { id: "u8", text: "- A slice that Implements: nothing yet." }]));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /unit u8 is not mapped/);
});

test("a unit mapped by another coverage file counts", async (t) => {
  const files = { ...withUnits([...UNITS, { id: "u9", text: "- Late." }]), "openspec/coverage/beta.json": coverageFile([{ unit: "u9", requirements: ["Other rule"] }]) };
  assert.deepEqual(await run(t, files), []);
});

test("a mapped name that no change defines fails", async (t) => {
  const findings = await run(t, withMappings([{ unit: "u1", requirements: ["Ports are narrow", "Ghost rule"] }, ...MAPPINGS.slice(1)]));
  assert.deepEqual(findings, ['openspec/coverage/alpha.json: unit u1 maps requirement "Ghost rule", which no change defines']);
});

test("a name counts as defined in a main spec, an active ADDED, an archived ADDED or a RENAMED TO", async (t) => {
  const files = {
    [archivedDeltaPath("old", "core/archived")]: deltaText({ purpose: PURPOSE, added: [requirementText("Archived rule")] }),
    [deltaPath("beta", "core/renamed")]: "## RENAMED Requirements\n\n- FROM: `### Requirement: Old name`\n- TO: `### Requirement: New name`\n",
    ...withMappings([{ unit: "u1", requirements: ["Ports are narrow", "Other rule", "Archived rule", "New name"] }, ...MAPPINGS.slice(1)]),
  };
  assert.deepEqual(await run(t, files), []);
});

test("a name that is only modified, removed or renamed away from is not defined by that change", async (t) => {
  const files = {
    [deltaPath("beta", "core/touched")]: deltaText({ modified: [requirementText("Only modified")], removed: ["Only removed"] })
      + "\n## RENAMED Requirements\n\n- FROM: `### Requirement: Only renamed`\n- TO: `### Requirement: Renamed to`\n",
    ...withMappings([{ unit: "u1", requirements: ["Only modified", "Only removed", "Only renamed"] }, ...MAPPINGS.slice(1)]),
  };
  const findings = await run(t, files);
  assert.equal(findings.length, 3);
  assert.match(findings.join("\n"), /"Only modified"[\s\S]*"Only removed"[\s\S]*"Only renamed"/);
});

test("a history mapping must name a history ledger ID that has a superseding ID", async (t) => {
  const mappings = (ids) => withMappings([MAPPINGS[0], { unit: "u2", history: ids }, MAPPINGS[2]]);
  assert.deepEqual(await run(t, mappings(["D002"])), []);
  assert.deepEqual((await run(t, mappings(["D003"]))).map((f) => f.replace(/^.*?: /, "")), ["unit u2 maps history ID D003, which has no superseding ID"]);
  assert.deepEqual((await run(t, mappings(["D001"]))).map((f) => f.replace(/^.*?: /, "")), ["unit u2 maps history ID D001, whose status is active, not history"]);
  assert.deepEqual((await run(t, mappings(["D404"]))).map((f) => f.replace(/^.*?: /, "")), ["unit u2 maps history ID D404, which is not in the ledger"]);
});

test("a deferred mapping must name a deferred ledger ID", async (t) => {
  const mappings = (ids) => withMappings([MAPPINGS[0], MAPPINGS[1], { unit: "u3", deferred: ids }]);
  assert.deepEqual(await run(t, mappings(["D004"])), []);
  assert.deepEqual((await run(t, mappings(["D002"]))).map((f) => f.replace(/^.*?: /, "")), ["unit u3 maps deferred ID D002, whose status is history, not deferred"]);
  assert.deepEqual((await run(t, mappings(["D404"]))).map((f) => f.replace(/^.*?: /, "")), ["unit u3 maps deferred ID D404, which is not in the ledger"]);
});

test("every ID of a history or deferred list is checked, not only the first", async (t) => {
  const findings = await run(t, withMappings([MAPPINGS[0], { unit: "u2", history: ["D002", "D001"] }, { unit: "u3", deferred: ["D004", "D001"] }]));
  assert.equal(findings.length, 2);
});

test("a decision ID that is not in the ledger fails, and a plan-reading ID is a ledger ID", async (t) => {
  const mappings = (ids) => withMappings([{ unit: "u1", requirements: ["Other rule"], decisions: ids }, ...MAPPINGS.slice(1)]);
  assert.deepEqual(await run(t, mappings(["D001", "D005"])), []);
  assert.deepEqual((await run(t, mappings(["D404"]))).map((f) => f.replace(/^.*?: /, "")), ["unit u1 maps decision D404, which is not in the ledger"]);
});

test("a mapping needs exactly one of requirements, history and deferred, each a non-empty list of text", async (t) => {
  const bad = [
    { unit: "u1" },
    { unit: "u1", requirements: ["Other rule"], history: ["D002"] },
    { unit: "u1", requirements: [] },
    { unit: "u1", requirements: "Other rule" },
    { unit: "u1", requirements: ["Other rule", 7] },
    { unit: "u1", requirements: ["Other rule"], decisions: "D001" },
    { requirements: ["Other rule"] },
    "u1",
    null,
  ];
  for (const entry of bad) {
    const findings = await run(t, withMappings([entry, ...MAPPINGS.slice(1)]));
    assert.match(findings[0], /^openspec\/coverage\/alpha\.json: mappings\[0\] /, JSON.stringify(entry));
  }
});

test("two units with the same id are named, so one mapping cannot cover both", async (t) => {
  const files = { ...withUnits(UNITS), "openspec/plan-units/s07.json": unitsFile([{ id: "u1", text: "- Again." }]) };
  assert.deepEqual(await run(t, files), ["openspec/plan-units/s07.json: unit u1 is listed twice: openspec/plan-units/s06.json and openspec/plan-units/s07.json"]);
});

test("a missing folder, a folder without units, a broken file and a wrong shape are findings", async (t) => {
  const noUnits = makeTree(t, { ...LEDGER, ...SPECS, ...withMappings(MAPPINGS) });
  assert.deepEqual(await check({ root: noUnits }), ["openspec/plan-units is missing"]);
  assert.deepEqual((await run(t, withUnits([]))), ["openspec/plan-units holds no plan unit"]);
  const broken = await run(t, { "openspec/plan-units/s07.json": "{nope" });
  assert.deepEqual(broken, ["openspec/plan-units/s07.json: not valid JSON"]);
  const shape = await run(t, { "openspec/plan-units/s07.json": "[]", "openspec/coverage/beta.json": '{"mappings": 3}' });
  assert.deepEqual(shape, [
    'openspec/plan-units/s07.json: must be an object with a "units" array',
    'openspec/coverage/beta.json: must be an object with a "mappings" array',
  ]);
  const unitShape = await run(t, { "openspec/plan-units/s07.json": unitsFile([{ text: "no id" }, { id: "u7", text: 3 }]) });
  assert.equal(unitShape.length, 2);
  assert.match(unitShape[0], /s07\.json: units\[0\] needs a string "id"/);
});

test("a tree with units but no coverage folder names the folder and every unit", async (t) => {
  const root = makeTree(t, { ...LEDGER, ...SPECS, ...withUnits(UNITS) });
  const findings = await check({ root });
  assert.equal(findings[0], "openspec/coverage is missing");
  assert.equal(findings.length, 1 + UNITS.length);
});

test("run as a script, it prints ok and exits 0 on a clean tree and exits 1 with the findings otherwise", (t) => {
  const clean = spawnSync(process.execPath, [SCRIPT], { cwd: makeTree(t, TREE), encoding: "utf8" });
  assert.equal(clean.status, 0);
  assert.equal(clean.stdout.trim(), "coverage: ok");
  const dirty = spawnSync(process.execPath, [SCRIPT], { cwd: makeTree(t, { ...TREE, ...withUnits([...UNITS, { id: "u9", text: "- x" }]) }), encoding: "utf8" });
  assert.equal(dirty.status, 1);
  assert.match(dirty.stderr, /unit u9 is not mapped/);
});

test("importing the module does not run it", () => {
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", `import ${JSON.stringify(SCRIPT)}; console.log("imported")`], { encoding: "utf8", cwd: "/" });
  assert.equal(out.trim(), "imported");
});
