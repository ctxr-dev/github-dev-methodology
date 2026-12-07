import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FolderError } from "../../core/data.mjs";
import { loadSinks } from "../../core/fs-atomic.mjs";
import { DIRECTORY_KIND } from "../../core/request/directory.mjs";
import { STORE_KIND } from "../../core/request/store.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const TRANSPORT = "providers/github/transport.mjs";
const SINK_KINDS = Object.freeze([DIRECTORY_KIND, STORE_KIND]);
const FORBIDDEN_IMPORT = /\b(?:from\s*|import\s*\(\s*|import\s+)["'][^"']*\/(?:providers|clients)\//;
const GITHUB_WORD = /github|graphql|\bgh\b/i;
const VERSION_CONSTANT = /export const API_VERSION = "([^"]+)"/;
const HEADER_CONSTANT = /export const VERSION_HEADER = "([^"]+)"/;
const DIRECT_API = /\b(?:run|spawn|spawnSync|execFile|execFileSync)\(\s*["']gh["']\s*,\s*\[\s*["']api["'][^;]*/g;
const LOGIN_READ = /"user"\s*,\s*"--jq"\s*,\s*"\.login"/;
const LOGIN_READERS = Object.freeze(["bootstrap.mjs", "providers/github/login.mjs"]);
const CHANGELOG_RECORD = "tests/fixtures/request/changelog-reread.json";
const CHANGELOG_DECISION = "D081";
const CHANGELOG_KINDS = Object.freeze(["new", "changed", "deprecated", "removed"]);
const CHANGELOG_SOURCES = Object.freeze(["graphql", "rest"]);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function sourcesOf(root, folder = "") {
  const dir = join(root, SKILL, "scripts", folder);
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir, { recursive: true }).filter((name) => name.endsWith(".mjs")).sort();
  return names.map((name) => [folder === "" ? name : `${folder}/${name}`, readFileSync(join(dir, name), "utf8")]);
}

export function genericProblems(files) {
  return files.flatMap(([path, source]) => [
    ...(FORBIDDEN_IMPORT.test(source) ? [`${path} imports a provider or a client`] : []),
    ...(GITHUB_WORD.test(source) ? [`${path} holds a GitHub word, so it is not generic`] : []),
  ]);
}

export function versionProblems(files) {
  const source = files.find(([path]) => path === TRANSPORT)?.[1] ?? "";
  const version = VERSION_CONSTANT.exec(source)?.[1];
  const header = HEADER_CONSTANT.exec(source)?.[1];
  if (version === undefined || header === undefined) return [`${TRANSPORT} must export API_VERSION and VERSION_HEADER as plain string constants`];
  const holders = files.filter(([, text]) => text.includes(version) || text.toLowerCase().includes(header.toLowerCase())).map(([path]) => path);
  return holders.length === 1 && holders[0] === TRANSPORT ? [] : [`the API version must be set only in ${TRANSPORT}, found in: ${holders.join(", ")}`];
}

export function directApiProblems(files) {
  return files.flatMap(([path, source]) => {
    const direct = [...source.matchAll(DIRECT_API)].filter(([call]) => !(LOGIN_READERS.includes(path) && LOGIN_READ.test(call)));
    return direct.length === 0 ? [] : [`${path} calls gh api directly: send the request through the transport`];
  });
}

async function sinkProblems(root) {
  try {
    const { kinds } = loadSinks(join(root, SKILL, "assets/sinks"));
    return SINK_KINDS.filter((kind) => kinds.get(kind)?.slice !== "request-layer").map((kind) => `assets/sinks/request-layer.json must map the file kind "${kind}"`);
  } catch (error) {
    if (error instanceof FolderError) return error.problems;
    throw error;
  }
}

const isDay = (value) => typeof value === "string" && ISO_DAY.test(value) && !Number.isNaN(Date.parse(value));
const isFilled = (value) => typeof value === "string" && value.trim() !== "";
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function sourceProblems(name, source, record) {
  const label = `${CHANGELOG_RECORD} sources.${name}`;
  if (!isObject(source)) return [`${label} is missing`];
  const badDates = ["readFrom", "readThrough"].filter((key) => !isDay(source[key]));
  if (badDates.length > 0) return badDates.map((key) => `${label}.${key} must be a YYYY-MM-DD date`);
  const named = Array.isArray(source.documents) && source.documents.length > 0 && source.documents.every(isFilled);
  return [
    ...(source.readFrom > record.apiVersion ? [`${label}.readFrom ${source.readFrom} starts after the API version date ${record.apiVersion}, so the entries in between were not read`] : []),
    ...(source.readThrough < source.readFrom ? [`${label}.readThrough ${source.readThrough} is before readFrom ${source.readFrom}`] : []),
    ...(source.readThrough > record.readOn ? [`${label}.readThrough ${source.readThrough} is after readOn ${record.readOn}`] : []),
    ...(named ? [] : [`${label}.documents must name what was read`]),
  ];
}

function findingProblems(finding, index) {
  const label = `${CHANGELOG_RECORD} findings[${index}]`;
  const row = isObject(finding) ? finding : {};
  return [
    ...(CHANGELOG_SOURCES.includes(row.source) ? [] : [`${label}.source must be one of ${CHANGELOG_SOURCES.join(", ")}`]),
    ...(CHANGELOG_KINDS.includes(row.kind) ? [] : [`${label}.kind must be one of ${CHANGELOG_KINDS.join(", ")}`]),
    ...["api", "calmer"].filter((key) => !isFilled(row[key])).map((key) => `${label}.${key} is empty`),
  ];
}

function changelogRecordProblems(record, transportVersion) {
  if (!isObject(record)) return [`${CHANGELOG_RECORD} must hold one JSON object`];
  if (record.apiVersion !== transportVersion) return [`${CHANGELOG_RECORD} apiVersion is ${record.apiVersion}, but the transport sends ${transportVersion}; re-read the changelogs for that version`];
  const findings = Array.isArray(record.findings) ? record.findings : [];
  const covered = new Set(findings.map((finding) => finding?.kind));
  return [
    ...(record.decision === CHANGELOG_DECISION ? [] : [`${CHANGELOG_RECORD} decision must be ${CHANGELOG_DECISION}`]),
    ...(isDay(record.readOn) && record.readOn >= record.apiVersion ? [] : [`${CHANGELOG_RECORD} readOn must be a YYYY-MM-DD date on or after ${record.apiVersion}`]),
    ...CHANGELOG_SOURCES.flatMap((name) => sourceProblems(name, record.sources?.[name], record)),
    ...(findings.length === 0 ? [`${CHANGELOG_RECORD} findings must list what the read found`] : []),
    ...findings.flatMap(findingProblems),
    ...CHANGELOG_KINDS.filter((kind) => !covered.has(kind)).map((kind) => `${CHANGELOG_RECORD} has no finding of kind "${kind}"`),
  ];
}

async function changelogProblems(root) {
  const recordPath = join(root, CHANGELOG_RECORD);
  if (!existsSync(recordPath)) return [`${CHANGELOG_RECORD} is missing; the GitHub changelogs must be re-read before this layer ships (${CHANGELOG_DECISION})`];
  const transportPath = join(root, SKILL, "scripts", TRANSPORT);
  const version = existsSync(transportPath) ? VERSION_CONSTANT.exec(readFileSync(transportPath, "utf8"))?.[1] : undefined;
  if (version === undefined) return [`${TRANSPORT} must export API_VERSION as a plain string constant`];
  let record;
  try {
    record = JSON.parse(readFileSync(recordPath, "utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) return [`${CHANGELOG_RECORD} is not valid JSON: ${error.message}`];
    throw error;
  }
  return changelogRecordProblems(record, version);
}

export const checks = Object.freeze([
  { name: "request-layer core files are generic", run: async (root) => genericProblems(sourcesOf(root, "core/request")) },
  { name: "request-layer API version has one home", run: async (root) => versionProblems(sourcesOf(root)) },
  { name: "request-layer sends GitHub calls only through the transport", run: async (root) => directApiProblems(sourcesOf(root)) },
  { name: "request-layer sink file maps its kind", run: sinkProblems },
  { name: "request-layer changelog record covers the API version", run: changelogProblems },
]);
