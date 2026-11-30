import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { guarded, runMain } from "../gate/cli.mjs";
import { EXIT, GateError } from "../gate/errors.mjs";

export const CLIENTS = ["claude", "codex", "omp"];
export const TOPICS = ["hooks", "masking", "timing", "ask-ui", "nested"];
export const SHARED_FIXTURE = "all-payload-cost";
export const TABLE_BUDGET_MS = { pre: 150, post: 150, sum: 300 };

const USAGE = "usage: node tests/tools/wave0/exit-table.mjs [--check] [--fixtures <dir>] [--out <file>]";
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DEFAULT_FIXTURES = join(REPO_ROOT, "tests", "fixtures", "live", "clients");
const DEFAULT_OUT = join(REPO_ROOT, "tests", "fixtures", "live", "exit-table.md");
const VERSION = /\d+\.\d+\.\d+(?:[-+][\w.]+)?/;

const isUnavailable = (value) => value !== null && typeof value === "object" && value.status === "unavailable";
const isMissing = (value) => value === undefined || value === null;

export function fixtureFile(client, topic) {
  return `${client}-${topic}`;
}

export function loadFixtures(dir, deps = {}) {
  const exists = deps.exists ?? existsSync;
  const readText = deps.readText ?? ((path) => readFileSync(path, "utf8"));
  const names = [SHARED_FIXTURE, ...CLIENTS.flatMap((client) => TOPICS.map((topic) => fixtureFile(client, topic)))];
  const fixtures = {};
  for (const name of names) {
    const path = join(dir, `${name}.json`);
    if (!exists(path)) {
      fixtures[name] = null;
      continue;
    }
    try {
      fixtures[name] = JSON.parse(readText(path));
    } catch {
      throw new GateError(`${path} is not valid JSON`);
    }
  }
  return fixtures;
}

function field(fixtures, name, key) {
  const fixture = fixtures[name];
  if (fixture === null || fixture === undefined) return { gap: `fixture ${name}.json is missing` };
  if (isUnavailable(fixture.summary)) return { gap: `${name}.json is unavailable: ${fixture.summary.reason ?? "no reason recorded"}`, unavailable: true };
  const value = fixture.summary?.[key];
  if (isMissing(value)) return { gap: `${name}.json has no summary.${key}` };
  if (isUnavailable(value)) return { gap: `${name}.json summary.${key} is unavailable: ${value.reason ?? "no reason recorded"}`, unavailable: true };
  return { value };
}

function versionOf(fixtures, client) {
  for (const topic of TOPICS) {
    const text = fixtures[fixtureFile(client, topic)]?.versions?.[client];
    const match = typeof text === "string" ? VERSION.exec(text) : null;
    if (match) return match[0];
  }
  return null;
}

function dateOf(fixtures, client) {
  const dates = TOPICS.map((topic) => fixtures[fixtureFile(client, topic)]?.date).filter((date) => typeof date === "string");
  return dates.length === 0 ? null : dates.sort().at(-1);
}

const MAIN_COLUMNS = [
  ["denyForm", "hooks", "denyForm"],
  ["resultEvent", "masking", "resultHookEvent"],
  ["resultMask", "masking", "resultMask"],
  ["failedCallEvent", "masking", "failedCallEvent"],
  ["failedCallMask", "masking", "failedCallMask"],
  ["askWithoutUi", "hooks", "askWithoutUi"],
  ["askUnderBypass", "hooks", "askUnderBypass"],
  ["askTextMax", "ask-ui", "askTextMax"],
  ["askLinesMax", "ask-ui", "askLinesMax"],
];

const FACT_COLUMNS = [
  ["shellKeepsCwd", "hooks", "shellKeepsCwd"],
  ["payloadCwdFollows", "hooks", "payloadCwdFollows"],
  ["permissionModeInPayload", "hooks", "permissionModeInPayload"],
  ["toolNameInHeader", "hooks", "toolNameInHeader"],
  ["sessionIdEqualsPayload", "hooks", "sessionIdEqualsPayload"],
  ["sessionIdVariable", "hooks", "sessionIdVariable"],
  ["toolResult8000ShownInFull", "ask-ui", "toolResult8000ShownInFull"],
  ["hooksOffWithoutVisibleCommand", "nested", "hooksOffWithoutVisibleCommand"],
];

const TIMING_COLUMNS = [
  ["p95Ms", "timing", "p95Ms"],
  ["budgetMs", "timing", "budgetMs"],
  ["withinBudget", "timing", "withinBudget"],
  ["inputSizeLimitBytes", "timing", "inputSizeLimitBytes"],
  ["loadAverage", "timing", "loadAverage"],
];

function collect(fixtures, client, columns) {
  const cells = {};
  const gaps = [];
  for (const [column, topic, key] of columns) {
    const found = field(fixtures, fixtureFile(client, topic), key);
    if (found.gap === undefined) cells[column] = found.value;
    else {
      cells[column] = found.unavailable ? "unavailable" : "missing";
      gaps.push({ client, column, reason: found.gap, kind: cells[column] });
    }
  }
  return { cells, gaps };
}

export function buildModel(fixtures) {
  const rows = [];
  const gaps = [];
  for (const client of CLIENTS) {
    const main = collect(fixtures, client, MAIN_COLUMNS);
    const facts = collect(fixtures, client, FACT_COLUMNS);
    const timing = collect(fixtures, client, TIMING_COLUMNS);
    const testedUpTo = versionOf(fixtures, client);
    if (testedUpTo === null) gaps.push({ client, column: "testedUpTo", reason: `no ${client} fixture records versions.${client}`, kind: "missing" });
    rows.push({ client, testedUpTo: testedUpTo ?? "missing", recordedOn: dateOf(fixtures, client), main: main.cells, facts: facts.cells, timing: timing.cells });
    gaps.push(...main.gaps, ...facts.gaps, ...timing.gaps);
  }
  const shared = {};
  for (const key of ["wrapperCopyCost24MB", "nodeScanMs"]) {
    const found = field(fixtures, SHARED_FIXTURE, key);
    shared[key] = found.gap === undefined ? found.value : found.unavailable ? "unavailable" : "missing";
    if (found.gap !== undefined) gaps.push({ client: "all", column: key, reason: found.gap, kind: shared[key] });
  }
  return { rows, shared, gaps };
}

function weakeningOf(row) {
  const found = [];
  const { main, timing, facts } = row;
  if (main.denyForm === "none") found.push("denyForm is none: the locks are not enforced");
  if (main.resultMask === "none") found.push("no result hook can replace a tool result");
  if (main.failedCallMask === "no" || main.failedCallEvent === "none") found.push("the output of a failed call cannot be masked");
  if (main.askWithoutUi === "passes" || main.askWithoutUi === "fails") found.push(`an ask ${main.askWithoutUi} without a UI`);
  if (timing.withinBudget === false) found.push("the measured p95 misses the budget of the timing table");
  if (typeof facts.hooksOffWithoutVisibleCommand === "number" && facts.hooksOffWithoutVisibleCommand > 0) found.push(`${facts.hooksOffWithoutVisibleCommand} switch(es) turn hooks off without a command the guard can see`);
  for (const column of ["denyForm", "resultMask", "failedCallMask", "askWithoutUi"]) if (main[column] === "unavailable") found.push(`${column} was not measured (declared unavailable): the locks of this client are not proven`);
  return found;
}

export function findWeakening(model) {
  return model.rows.flatMap((row) => weakeningOf(row).map((text) => ({ client: row.client, text })));
}

export function cell(value) {
  if (isMissing(value)) return "missing";
  if (typeof value === "boolean" || typeof value === "number" || typeof value === "string") return String(value);
  if (Array.isArray(value) && value.every((item) => typeof item === "number")) return String(Number(value[0].toFixed(2)));
  if (typeof value === "object" && "present" in value) return value.present ? `present (${value.field ?? `max offset ${value.offsetMax}`})` : "absent";
  if (typeof value === "object" && "pre" in value && "post" in value) return `pre ${value.pre} / post ${value.post} / sum ${value.sum}`;
  if (typeof value === "object" && "preToolUse" in value && "resultHook" in value) return `pre ${value.preToolUse}; result ${value.resultHook}`;
  return JSON.stringify(value);
}

const line = (cells) => `| ${cells.join(" | ")} |`;
const rule = (count) => line(Array.from({ length: count }, () => "---"));

function table(headers, rows) {
  return [line(headers), rule(headers.length), ...rows.map(line)].join("\n");
}

function askCell(value) {
  return value === "unavailable" ? "none" : cell(value);
}

function renderMain(model) {
  const headers = ["client", "testedUpTo", ...MAIN_COLUMNS.map(([column]) => column)];
  return table(headers, model.rows.map((row) => [row.client, row.testedUpTo, ...MAIN_COLUMNS.map(([column]) => (column.startsWith("askText") || column.startsWith("askLines") ? askCell(row.main[column]) : cell(row.main[column])))]));
}

function renderTiming(model) {
  const headers = ["client", "p95 ms (pre / post / sum)", "budget ms", "withinBudget", "inputSizeLimitBytes", "loadAverage at run"];
  return table(headers, model.rows.map(({ client, timing }) => [client, cell(timing.p95Ms), cell(timing.budgetMs ?? TABLE_BUDGET_MS), cell(timing.withinBudget), cell(timing.inputSizeLimitBytes), cell(timing.loadAverage)]));
}

function renderFacts(model) {
  const columns = FACT_COLUMNS.map(([column]) => column);
  return table(["client", ...columns], model.rows.map((row) => [row.client, ...columns.map((column) => cell(row.facts[column]))]));
}

function sharedCell(value) {
  if (isMissing(value)) return "missing";
  if (typeof value === "object" && "ms" in value) return `${value.ms} ms, ${value.peakRssMB} MB (${value.shell ?? "shell"}); dash ${value.dashMs} ms, ${value.dashPeakRssMB} MB`;
  if (typeof value === "object") return Object.entries(value).map(([size, ms]) => `${size} ${ms} ms`).join(" / ");
  return String(value);
}

function renderShared(model) {
  const { wrapperCopyCost24MB: copy, nodeScanMs: scan } = model.shared;
  return table(["measure", "value"], [
    ["wrapper copy of a 24 MB payload (p50, peak MB)", sharedCell(copy)],
    ["node scan of one result (p50, process start included)", sharedCell(scan)],
  ]);
}

function renderList(items, empty) {
  return items.length === 0 ? empty : items.map((item) => `- ${item}`).join("\n");
}

export function renderPage(model) {
  const weakening = findWeakening(model);
  const missing = model.gaps.filter((gap) => gap.kind === "missing").map(({ client, column, reason }) => `${client} ${column}: ${reason}`);
  const declared = model.gaps.filter((gap) => gap.kind === "unavailable").map(({ client, column, reason }) => `${client} ${column}: ${reason}`);
  const recorded = model.rows.map((row) => `${row.client} ${row.testedUpTo} on ${row.recordedOn ?? "missing"}`).join("; ");
  return [
    "# Wave 0 exit table",
    "",
    "Generated by `tests/tools/wave0/exit-table.mjs` from `tests/fixtures/live/clients/*.json`. Do not edit by hand: `validate release` regenerates this page and fails on a difference.",
    "",
    `Recorded with: ${recorded}.`,
    "",
    "## One row per client",
    "",
    renderMain(model),
    "",
    "## Measurements against the timing table",
    "",
    renderTiming(model),
    "",
    renderShared(model),
    "",
    "## Adapter facts",
    "",
    renderFacts(model),
    "",
    "## Findings that weaken what Gate 1 reviewed",
    "",
    renderList(weakening.map(({ client, text }) => `${client}: ${text}`), "None."),
    "",
    "## Gaps in the fixtures",
    "",
    renderList(missing, "None."),
    "",
    "## Declared unavailable",
    "",
    renderList(declared, "None."),
    "",
  ].join("\n");
}

function parseArguments(argv) {
  const options = { check: false, fixtures: DEFAULT_FIXTURES, out: DEFAULT_OUT };
  for (let index = 0; index < argv.length; index += 1) {
    const word = argv[index];
    if (word === "--check") options.check = true;
    else if (word === "--fixtures" || word === "--out") {
      const value = argv[index + 1];
      if (value === undefined) throw new GateError(USAGE, EXIT.usage);
      options[word.slice(2)] = resolve(value);
      index += 1;
    } else throw new GateError(USAGE, EXIT.usage);
  }
  return options;
}

export async function execute(argv, io, deps = {}) {
  const options = parseArguments(argv);
  const model = buildModel(loadFixtures(options.fixtures, deps));
  const page = renderPage(model);
  const readText = deps.readText ?? ((path) => readFileSync(path, "utf8"));
  const exists = deps.exists ?? existsSync;
  if (options.check) {
    if (!exists(options.out) || readText(options.out) !== page) throw new GateError(`${options.out} differs from the generated page: run node tests/tools/wave0/exit-table.mjs`);
    io.out(`${options.out} matches the fixtures\n`);
    return EXIT.ok;
  }
  (deps.writeText ?? writeFileSync)(options.out, page);
  const missing = model.gaps.filter((gap) => gap.kind === "missing").length;
  io.out(`wrote ${options.out} with ${missing} missing field(s), ${model.gaps.length - missing} declared unavailable and ${findWeakening(model).length} weakening finding(s)\n`);
  return missing === 0 ? EXIT.ok : EXIT.notReady;
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
