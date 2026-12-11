import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { main } from "../../calmer.mjs";
import { FolderError, compileSchema } from "../../core/data.mjs";
import { loadSinks } from "../../core/fs-atomic.mjs";
import { checkEnvelope, createOutput } from "../../core/output.mjs";
import { CLIENT_FACTS, NEUTRAL_ENUMS, REVIEW_REASONS, UPSTREAM_METHODS, UPSTREAM_TARGET, checkPerson, checkSnapshot } from "../../core/ports.mjs";
import { checkPreview, previewDigest } from "../../core/preview.mjs";

const EMISSIONS = new URL("../../../../../../../tests/seams/lib/real-output/", import.meta.url);

const SKILL = "plugins/calmer/skills/calmer";
const EXIT_TABLE_PAGE = "tests/fixtures/live/exit-table.md";
const EXIT_TABLE_FIXTURES = "tests/fixtures/live/clients";
const FIXTURES = "tests/fixtures/contracts";
const SCHEMAS = "schemas";
const MASK_EXAMPLE = /^[A-Za-z0-9_-]{1,8}\*{4}\.\.\.\(\d+\)$/;
const same = (name, have, want) => (JSON.stringify(have) === JSON.stringify(want) ? [] : [`${name} differs from the frozen list`]);

function checkEnums(value) {
  const unknown = Object.keys(value ?? {}).filter((name) => !(name in NEUTRAL_ENUMS)).map((name) => `enums.${name} is not frozen in ports`);
  return [...Object.entries(NEUTRAL_ENUMS).flatMap(([name, list]) => same(`enums.${name}`, value?.[name], list)), ...unknown];
}

function checkReasons(value) {
  return [...(value?.count === 23 ? [] : ["count must be 23"]), ...same("reasons", value?.values, REVIEW_REASONS)];
}

function checkMaskingContract(value) {
  const problems = same("masking exports", value?.exports, ["mask", "scan", "assertSendable"]);
  for (const name of value?.exports ?? []) if (typeof value?.signatures?.[name] !== "string") problems.push(`signature of ${name} is missing`);
  problems.push(...same("masking profiles", value?.profiles, ["block", "mask"]));
  if (!MASK_EXAMPLE.test(String(value?.example))) problems.push("the mask example does not follow <prefix>****...(<n>)");
  problems.push(...same("loadFolder result keys", value?.folderResult, ["digest", "entries"]));
  return problems;
}

function checkTextClasses(value) {
  const problems = same("text-class exports", value?.exports, ["classify"]);
  problems.push(...same("refused classes", value?.refusedClasses, ["Cc", "Cf", "Zl", "Zp", "Co", "Cn"]));
  problems.push(...same("joiners", value?.joiners, ["U+200C", "U+200D"]));
  if (value?.combiningMarksMax !== 4) problems.push("combiningMarksMax must be 4");
  if (value?.allowedSpace !== "U+0020") problems.push("allowedSpace must be U+0020");
  if (value?.escapeForm !== "\\u<4 lowercase hex digits>") problems.push("escapeForm must be \\u<4 lowercase hex digits>");
  return problems;
}

const checkExecStream = (value) => [
  ...(String(value?.signature).includes("onChunk") && String(value?.signature).includes("signal") ? [] : ["the signature must name onChunk and signal"]),
  ...same("execStream result keys", value?.result, ["status", "stopped"]),
];

const checkUpstreamFixture = (value) => [...same("upstream methods", value?.methods, UPSTREAM_METHODS), ...(value?.target === UPSTREAM_TARGET ? [] : ["upstream target differs"])];
const checkPreviewFixture = (value) => [...checkPreview(value), ...(previewDigest(value) === value?.digest ? [] : ["the digest does not match the content"])];
const checkAttentionInput = (value) => checkSnapshot(value?.snapshot);
const checkAttentionOutput = (value) => (Array.isArray(value?.who) ? value.who.flatMap((who, at) => checkPerson(who, `who[${at}]`)) : []);
const checkPlanRerequests = (value) => checkSnapshot(value?.example?.snapshot);

export const CONTRACT_VALIDATORS = Object.freeze({
  envelope: checkEnvelope,
  snapshot: checkSnapshot,
  person: (value) => checkPerson(value),
  enums: checkEnums,
  reasons: checkReasons,
  preview: checkPreviewFixture,
  "attention-input": checkAttentionInput,
  "attention-output": checkAttentionOutput,
  "plan-rerequests": checkPlanRerequests,
  upstream: checkUpstreamFixture,
  "masking-contract": checkMaskingContract,
  "text-classes-contract": checkTextClasses,
  "exec-stream": checkExecStream,
});

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

function valuesOf(file, golden) {
  const text = readFileSync(file, "utf8");
  return golden.endsWith(".jsonl") ? text.split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [JSON.parse(text)];
}

function unlisted(dir, listed, where) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name !== "index.json" && !listed.has(entry.name)).map((entry) => `${entry.name} is in ${where} but not listed in index.json`);
}

function checkersOf(folder, payload, problems) {
  const checkers = [];
  if (payload.schema !== undefined) {
    const file = join(folder, SCHEMAS, payload.schema);
    try {
      checkers.push(compileSchema(readJson(file)));
    } catch (error) {
      problems.push(existsSync(file) ? `${payload.name}: the schema ${payload.schema} is not valid: ${error.message}` : `${payload.name}: the schema ${payload.schema} is missing`);
    }
  }
  if (payload.validator !== undefined) {
    if (Object.hasOwn(CONTRACT_VALIDATORS, payload.validator)) checkers.push(CONTRACT_VALIDATORS[payload.validator]);
    else problems.push(`${payload.name}: no validator named ${payload.validator}`);
  }
  if (payload.schema === undefined && payload.validator === undefined) problems.push(`${payload.name}: needs a schema or a validator`);
  return checkers;
}

function goldenProblems(folder, payload, checkers) {
  const file = join(folder, payload.golden);
  if (!existsSync(file)) return [`${payload.name}: the golden ${payload.golden} is missing`];
  let values;
  try {
    values = valuesOf(file, payload.golden);
  } catch {
    return [`${payload.name}: the golden ${payload.golden} is not valid JSON`];
  }
  return values.flatMap((value, at) => checkers.flatMap((check) => check(value)).map((problem) => `${payload.name}${values.length > 1 ? `:${at + 1}` : ""}: ${problem}`));
}

export function validateContracts(root) {
  const folder = join(root, FIXTURES);
  const index = readJson(join(folder, "index.json"));
  const problems = [
    ...unlisted(folder, new Set(index.payloads.map((payload) => payload.golden)), FIXTURES),
    ...unlisted(join(folder, SCHEMAS), new Set(index.payloads.map((payload) => payload.schema)), `${FIXTURES}/${SCHEMAS}`),
  ];
  for (const payload of index.payloads) {
    const checkers = checkersOf(folder, payload, problems);
    problems.push(...goldenProblems(folder, payload, checkers));
  }
  return problems;
}

async function printed(commandsDir, argv, makeContext) {
  const lines = [];
  const output = createOutput({ out: (text) => lines.push(text), err: (text) => lines.push(text), masker: { mask: (text) => text } });
  const exit = await main(argv, { commandsDir, output, loadMasker: async () => null, ...(makeContext === undefined ? {} : { makeContext }) });
  return { exit, lines };
}

async function demoProblems(root) {
  const commandsDir = join(root, FIXTURES, "demo-commands");
  const problems = [];
  for (const [argv, wantOk, wantExit] of [[["demo", "--json"], true, 0], [["broken", "--json"], false, 4]]) {
    const { exit, lines } = await printed(commandsDir, argv);
    const value = lines.length === 1 ? JSON.parse(lines[0]) : null;
    if (value === null) problems.push(`${argv.join(" ")} printed ${lines.length} lines instead of one envelope`);
    else problems.push(...checkEnvelope(value).map((problem) => `${argv.join(" ")}: ${problem}`), ...(value.ok === wantOk && exit === wantExit ? [] : [`${argv.join(" ")}: ok ${value.ok} and exit ${exit} differ from the fixture command`]));
  }
  return problems;
}

function emissionProblems(root, { label, schema, envelope, value, problems = [] }) {
  if (problems.length > 0) return problems.map((problem) => `${label}: ${problem}`);
  const own = [];
  const checkers = checkersOf(join(root, FIXTURES), { name: label, schema }, own);
  const found = envelope ?? value;
  const shape = envelope === undefined ? [] : checkEnvelope(envelope);
  return [...own, ...[...shape, ...checkers.flatMap((check) => check(found))].map((problem) => `${label}: ${problem}`)];
}

async function emissions(root) {
  const [init, secrets] = await Promise.all(["init-emissions.mjs", "secrets-emissions.mjs"].map((name) => import(new URL(name, EMISSIONS).href)));
  return [...(await init.initEmissions(printed)), ...(await secrets.writerEmissions()), secrets.manifestEmission(root)];
}

async function realOutputProblems(root) {
  return [...(await demoProblems(root)), ...(await emissions(root)).flatMap((emission) => emissionProblems(root, emission))];
}

async function sinkProblems(root) {
  try {
    loadSinks(join(root, SKILL, "assets/sinks"));
    return [];
  } catch (error) {
    if (error instanceof FolderError) return error.problems;
    throw error;
  }
}

async function factsProblems(root) {
  const page = join(root, EXIT_TABLE_PAGE);
  if (!existsSync(page)) return [`${EXIT_TABLE_PAGE} is missing`];
  const { compareFacts } = await import(pathToFileURL(join(root, "tests/repo-rules/lib/exit-table.mjs")).href);
  return compareFacts(CLIENT_FACTS, readFileSync(page, "utf8"));
}

async function exitTablePageProblems(root) {
  const { main: regenerate } = await import(pathToFileURL(join(root, "tests/tools/wave0/exit-table.mjs")).href);
  const messages = [];
  const exit = await regenerate(["--check", "--fixtures", join(root, EXIT_TABLE_FIXTURES), "--out", join(root, EXIT_TABLE_PAGE)], { out: () => {}, err: (text) => messages.push(text.trim()) });
  return exit === 0 ? [] : [messages.join("; ").replaceAll(`${root}/`, "") || `the exit table generator exited ${exit}`];
}

async function generatedProblems(root) {
  const { compare } = await import(pathToFileURL(join(root, "tests/tools/gen/cli.mjs")).href);
  const { stale, problems } = await compare({ root, dir: join(root, "tests/tools/gen") });
  return [...stale.map((path) => `${path} is stale: run npm run gen`), ...problems];
}

export const checks = Object.freeze([
  { name: "core-seams sink files load", run: sinkProblems },
  { name: "core-seams contract fixtures validate", run: async (root) => validateContracts(root) },
  { name: "core-seams real command output is an envelope", run: realOutputProblems },
  { name: "core-seams client facts equal the exit table", run: factsProblems },
  { name: "core-seams exit table page is regenerated from the fixtures", run: exitTablePageProblems },
  { name: "core-seams generated files are current", run: generatedProblems },
]);
