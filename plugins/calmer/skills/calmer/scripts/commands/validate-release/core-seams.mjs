import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { main } from "../../calmer.mjs";
import { FolderError } from "../../core/data.mjs";
import { loadSinks } from "../../core/fs-atomic.mjs";
import { checkEnvelope, createOutput } from "../../core/output.mjs";
import { CLIENT_FACTS, NEUTRAL_ENUMS, REVIEW_REASONS, UPSTREAM_METHODS, UPSTREAM_TARGET, checkPerson, checkSnapshot } from "../../core/ports.mjs";
import { checkPreview, previewDigest } from "../../core/preview.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const FIXTURES = "tests/fixtures/contracts";
const MASK_EXAMPLE = /^[A-Za-z0-9_-]{1,8}\*{4}\.\.\.\(\d+\)$/;
const same = (name, have, want) => (JSON.stringify(have) === JSON.stringify(want) ? [] : [`${name} differs from the frozen list`]);

function checkEnums(value) {
  const unknown = Object.keys(value ?? {}).filter((name) => !(name in NEUTRAL_ENUMS)).map((name) => `enums.${name} is not frozen in ports`);
  return [...Object.entries(NEUTRAL_ENUMS).flatMap(([name, list]) => same(`enums.${name}`, value?.[name], list)), ...unknown];
}

function checkReasons(value) {
  return [...(value?.count === 23 ? [] : ["count must be 23"]), ...same("reasons", value?.values, REVIEW_REASONS)];
}

function checkEvent(line) {
  const problems = [];
  if (line?.proto !== 1) problems.push("proto must be 1");
  for (const key of ["event", "pr", "verdict", "reason", "at"]) if (typeof line?.[key] !== "string" || line[key] === "") problems.push(`${key} must be a non-empty string`);
  if (typeof line?.needs_you !== "boolean") problems.push("needs_you must be a boolean");
  if (!Number.isInteger(line?.exit)) problems.push("exit must be an integer");
  if (REVIEW_REASONS.length === 23 && typeof line?.reason === "string" && !REVIEW_REASONS.includes(line.reason)) problems.push(`reason ${line.reason} is not in the frozen enum`);
  return problems;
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

export const CONTRACT_VALIDATORS = Object.freeze({
  envelope: checkEnvelope,
  snapshot: checkSnapshot,
  person: (value) => checkPerson(value),
  enums: checkEnums,
  reasons: checkReasons,
  preview: checkPreviewFixture,
  events: checkEvent,
  upstream: checkUpstreamFixture,
  "masking-contract": checkMaskingContract,
  "text-classes-contract": checkTextClasses,
  "exec-stream": checkExecStream,
});

function valuesOf(file, golden) {
  const text = readFileSync(file, "utf8");
  return golden.endsWith(".jsonl") ? text.split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [JSON.parse(text)];
}

export function validateContracts(root) {
  const folder = join(root, FIXTURES);
  const index = JSON.parse(readFileSync(join(folder, "index.json"), "utf8"));
  const problems = [];
  const listed = new Set(index.payloads.map((payload) => payload.golden));
  for (const entry of readdirSync(folder, { withFileTypes: true })) if (entry.isFile() && entry.name !== "index.json" && !listed.has(entry.name)) problems.push(`${entry.name} is in ${FIXTURES} but not listed in index.json`);
  for (const payload of index.payloads) {
    const validator = CONTRACT_VALIDATORS[payload.validator];
    const file = join(folder, payload.golden);
    if (validator === undefined) problems.push(`${payload.name}: no validator named ${payload.validator}`);
    else if (!existsSync(file)) problems.push(`${payload.name}: the golden ${payload.golden} is missing`);
    else {
      const values = valuesOf(file, payload.golden);
      values.forEach((value, at) => validator(value).forEach((problem) => problems.push(`${payload.name}${values.length > 1 ? `:${at + 1}` : ""}: ${problem}`)));
    }
  }
  return problems;
}

async function printed(commandsDir, argv) {
  const lines = [];
  const output = createOutput({ out: (text) => lines.push(text), err: (text) => lines.push(text), masker: { mask: (text) => text } });
  const exit = await main(argv, { commandsDir, output, loadMasker: async () => null });
  return { exit, lines };
}

async function realOutputProblems(root) {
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
  const { compareFacts } = await import(pathToFileURL(join(root, "tests/repo-rules/lib/exit-table.mjs")).href);
  return compareFacts(CLIENT_FACTS, readFileSync(join(root, "tests/fixtures/live/exit-table.md"), "utf8"));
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
  { name: "core-seams generated files are current", run: generatedProblems },
]);
