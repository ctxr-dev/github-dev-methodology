import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, sep } from "node:path";
import { guarded, runMain } from "../gate/cli.mjs";
import { GateError } from "../gate/errors.mjs";
import { RELEASE_RECORD, describeCommit } from "../gate/fingerprint.mjs";
import { resolveCommit, showFile } from "../gate/git.mjs";
import { verify } from "../gate/verify.mjs";

export const EXIT = Object.freeze({ ok: 0, findings: 1, usage: 2, unreadable: 3 });

const USAGE = "usage: node tests/tools/release/integrity.mjs [--rulesets] [--tarball] [--integrity [--write]] [--record] [--pack <file.tgz>]";
const RULESETS_PATH = "repos/{owner}/{repo}/rulesets";
const MAIN_REFS = ["~DEFAULT_BRANCH", "~ALL", "refs/heads/main"];
const TAG_REFS = ["~ALL", "refs/tags/v*"];
const PATTERN_DATA = "assets/data/secrets/";
const PLUGIN_DIR = "plugins/calmer";
const LIST_PATH = `${PLUGIN_DIR}/integrity.json`;
const LIST_VERSION = 2;
const TARBALL_ENTRY = "tarball";
const MAX_BUFFER = 64 * 1024 * 1024;
const TIMEOUT_MS = 120_000;
const SHOWN_PATHS = 3;
const CREDENTIAL_NAME = /^(?:\.env(?:\..+)?|\.npmrc|\.netrc|id_(?:rsa|dsa|ecdsa|ed25519)|secrets\.key|credentials(?:\..+)?|.+\.(?:pem|key|p12|pfx|jks))$/i;

export function spawnRun(command, args, { cwd, env } = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", maxBuffer: MAX_BUFFER, timeout: TIMEOUT_MS });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "", error: result.error ?? null };
}

const unreadable = (message) => new GateError(message, EXIT.unreadable);
const firstLine = (text) => String(text).trim().split("\n")[0] || "no message";
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const posixPath = (path) => path.split(sep).join("/");
const sortedKeys = (object) => Object.keys(object).sort();

function runChecked(run, command, args, options) {
  const result = run(command, args, options);
  if (result.error) throw unreadable(`${command} could not run: ${result.error.message}`);
  if (result.status !== 0) throw unreadable(`${command} ${args.slice(0, 2).join(" ")} failed with exit ${result.status}: ${firstLine(result.stderr)}`);
  return result.stdout;
}

function parseJson(text, what) {
  try {
    return JSON.parse(text);
  } catch {
    throw unreadable(`${what} is not valid JSON`);
  }
}

function requireBypassFields(ruleset) {
  if (Array.isArray(ruleset?.bypass_actors) && typeof ruleset.current_user_can_bypass === "string") return ruleset;
  throw unreadable(`ruleset "${ruleset?.name}" came back without bypass_actors or current_user_can_bypass, so this token cannot show that nobody can bypass it: the owner reads it in the browser`);
}

export function readRulesets(run, options = {}) {
  const listed = parseJson(runChecked(run, "gh", ["api", `${RULESETS_PATH}?per_page=100`], options), "the list of rulesets");
  if (!Array.isArray(listed)) throw unreadable("the list of rulesets is not a JSON array");
  return listed.map((summary) => {
    if (!Number.isInteger(summary?.id)) throw unreadable("a ruleset in the list has no numeric id");
    const detail = parseJson(runChecked(run, "gh", ["api", `${RULESETS_PATH}/${summary.id}`], options), `ruleset ${summary.id}`);
    return requireBypassFields(detail);
  });
}

const refsOf = (ruleset, key) => ruleset.conditions?.ref_name?.[key] ?? [];
const targets = (ruleset, kind, wanted) => ruleset.target === kind
  && refsOf(ruleset, "include").some((ref) => wanted.includes(ref))
  && !refsOf(ruleset, "exclude").some((ref) => wanted.includes(ref));
const hasRule = (rulesets, type) => rulesets.some((ruleset) => (ruleset.rules ?? []).some((rule) => rule.type === type));

const MAIN_RULES = Object.freeze([
  { type: "pull_request", wanted: true, say: "the main ruleset has no pull-request rule" },
  { type: "non_fast_forward", wanted: true, say: "the main ruleset lets a force-push through: it has no non_fast_forward rule" },
  { type: "deletion", wanted: true, say: "the main ruleset lets a deletion through: it has no deletion rule" },
  { type: "required_status_checks", wanted: false, say: "the main ruleset names a required status check, and nothing reports one on a pull request here" },
]);

function bypassFindings(ruleset) {
  const name = `ruleset "${ruleset.name}"`;
  const found = [];
  if (ruleset.enforcement !== "active") found.push(`${name}: enforcement is ${ruleset.enforcement}, not active`);
  if (!Array.isArray(ruleset.bypass_actors)) found.push(`${name}: bypass_actors is missing, so no bypass is shown`);
  else if (ruleset.bypass_actors.length > 0) found.push(`${name}: ${ruleset.bypass_actors.length} bypass actor(s) listed, and none may be`);
  if (ruleset.current_user_can_bypass !== "never") found.push(`${name}: current_user_can_bypass is ${ruleset.current_user_can_bypass}, not never`);
  return found;
}

export function rulesetFindings(rulesets) {
  const mains = rulesets.filter((ruleset) => targets(ruleset, "branch", MAIN_REFS));
  const tags = rulesets.filter((ruleset) => targets(ruleset, "tag", TAG_REFS));
  const found = [];
  if (mains.length === 0) found.push("no ruleset targets main");
  if (tags.length === 0) found.push("no ruleset targets the v* tags");
  for (const ruleset of [...mains, ...tags]) found.push(...bypassFindings(ruleset));
  if (mains.length > 0) found.push(...MAIN_RULES.filter(({ type, wanted }) => hasRule(mains, type) !== wanted).map(({ say }) => say));
  return found;
}

export function tarballPaths(packJson) {
  const parsed = parseJson(packJson, "the npm pack output");
  const files = Array.isArray(parsed) ? parsed[0]?.files : undefined;
  if (!Array.isArray(files)) throw unreadable("the npm pack output holds no file list");
  return files.map((file) => String(file.path)).sort();
}

export function readTarballFiles(run, options = {}) {
  return tarballPaths(runChecked(run, "npm", ["pack", "--ignore-scripts", "--dry-run", "--json"], options));
}

const underPatternData = (path) => path.includes(PATTERN_DATA);
const hasSegment = (path, name) => path.split("/").includes(name);

const FORBIDDEN = Object.freeze([
  { say: "the evals folder", test: (path) => hasSegment(path, "evals") },
  { say: "tests", test: (path) => hasSegment(path, "tests") || /\.test\.[cm]?js$/.test(path) },
  { say: "fixtures", test: (path) => hasSegment(path, "fixtures") },
  { say: "credential files", test: (path) => CREDENTIAL_NAME.test(basename(path)) },
]);

const REQUIRED = Object.freeze([
  { say: "the pattern data under assets/data/secrets", test: underPatternData },
  { say: "the manifest of the pattern data", test: (path) => underPatternData(path) && /manifest/i.test(basename(path)) },
  { say: "the notices of the pattern data", test: (path) => underPatternData(path) && /notice/i.test(basename(path)) },
]);

const listed = (hits) => (hits.length <= SHOWN_PATHS ? hits.join(", ") : `${hits.slice(0, SHOWN_PATHS).join(", ")} and ${hits.length - SHOWN_PATHS} more`);

export function tarballFindings(paths) {
  const ruleOf = (path) => FORBIDDEN.find(({ test }) => test(path));
  const found = [];
  for (const rule of FORBIDDEN) {
    const hits = paths.filter((path) => ruleOf(path) === rule);
    if (hits.length > 0) found.push(`the tarball holds ${rule.say}: ${listed(hits)}`);
  }
  for (const { say, test } of REQUIRED) if (!paths.some(test)) found.push(`the tarball lacks ${say}`);
  return found;
}

function hashFilesUnder(folder, skip = () => false) {
  const files = {};
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const full = join(entry.parentPath, entry.name);
    const path = posixPath(relative(folder, full));
    if (entry.isSymbolicLink()) throw unreadable(`${path} is a symlink, and a list of file digests cannot cover it`);
    if (entry.isFile() && !skip(path)) files[path] = sha256(readFileSync(full));
  }
  return Object.fromEntries(sortedKeys(files).map((path) => [path, files[path]]));
}

export function integrityList(root) {
  const folder = join(root, PLUGIN_DIR);
  if (!existsSync(folder)) throw unreadable(`${PLUGIN_DIR} does not exist under ${root}`);
  return hashFilesUnder(folder, (path) => path === "integrity.json");
}

export function integrityFindings(root) {
  const actual = integrityList(root);
  const listPath = join(root, LIST_PATH);
  if (!existsSync(listPath)) return [`${LIST_PATH} does not exist: write it with node tests/tools/release/integrity.mjs --integrity --write`];
  const { v, files: recorded } = parseJson(readFileSync(listPath, "utf8"), LIST_PATH);
  if (v !== LIST_VERSION || typeof recorded !== "object" || recorded === null) throw unreadable(`${LIST_PATH} is not a version ${LIST_VERSION} list of files`);
  return [
    ...sortedKeys(actual).filter((path) => !Object.hasOwn(recorded, path)).map((path) => `${path} is not in ${LIST_PATH}`),
    ...sortedKeys(actual).filter((path) => Object.hasOwn(recorded, path) && recorded[path] !== actual[path]).map((path) => `${path} differs from ${LIST_PATH}`),
    ...sortedKeys(recorded).filter((path) => !Object.hasOwn(actual, path)).map((path) => `${path} is in ${LIST_PATH} and is not in the plugin folder`),
  ];
}

export function writeIntegrity(root) {
  writeFileSync(join(root, LIST_PATH), `${JSON.stringify({ v: LIST_VERSION, files: integrityList(root) }, null, 2)}\n`);
  return LIST_PATH;
}

function readRecord(cwd) {
  const commit = resolveCommit(cwd, "HEAD");
  const text = showFile(cwd, commit, RELEASE_RECORD);
  if (text === null) throw unreadable(`${RELEASE_RECORD} is not in the tree of ${commit.slice(0, 12)}`);
  return { commit, record: parseJson(text, RELEASE_RECORD) };
}

export function recordFindings(cwd) {
  const { commit, record } = readRecord(cwd);
  const { fingerprint, gateDigest } = describeCommit(cwd, commit);
  return verify({ record, fingerprint, gateDigest, release: true }).problems;
}

export function packedFiles(tarball, run, options = {}) {
  const work = mkdtempSync(join(tmpdir(), "integrity-pack-"));
  try {
    runChecked(run, "tar", ["-xzf", tarball, "-C", work], options);
    if (!existsSync(join(work, "package"))) throw unreadable(`${tarball} holds no package folder, so npm did not pack it`);
    return hashFilesUnder(join(work, "package"));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function packFindings(packed, record) {
  const entry = (record?.matrix ?? []).find((candidate) => candidate?.name === TARBALL_ENTRY);
  if (!Array.isArray(entry?.files)) return [`the matrix section of the record has no ${TARBALL_ENTRY} entry with a list of files`];
  const recorded = Object.fromEntries(entry.files.map((file) => [file.path, file.sha256]));
  return [
    ...sortedKeys(packed).filter((path) => !Object.hasOwn(recorded, path)).map((path) => `the tarball holds ${path}, which the matrix did not pack`),
    ...sortedKeys(packed).filter((path) => Object.hasOwn(recorded, path) && recorded[path] !== packed[path]).map((path) => `${path} in the tarball differs from the file that the matrix packed`),
    ...sortedKeys(recorded).filter((path) => !Object.hasOwn(packed, path)).map((path) => `the tarball lacks ${path}, which the matrix packed`),
  ];
}

const SWITCHES = ["rulesets", "tarball", "integrity", "write", "record"];

export function parseArgs(argv) {
  const options = { rulesets: false, tarball: false, integrity: false, write: false, record: false, pack: null };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const next = argv[index + 1];
    if (flag === "--pack" && next !== undefined && !next.startsWith("--")) options.pack = argv[++index];
    else if (flag.startsWith("--") && SWITCHES.includes(flag.slice(2))) options[flag.slice(2)] = true;
    else return null;
  }
  const chosen = options.rulesets || options.tarball || options.integrity || options.record || options.pack !== null;
  return chosen && (!options.write || options.integrity) ? options : null;
}

function execute(argv, io, deps) {
  const options = parseArgs(argv);
  if (options === null) {
    io.err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const run = deps.run ?? spawnRun;
  const where = { cwd: io.cwd, env: io.env };
  const findings = [];
  const checked = [];
  const step = (label, found) => {
    checked.push(label);
    findings.push(...found);
  };
  if (options.rulesets) step("rulesets", rulesetFindings(readRulesets(run, where)));
  if (options.tarball) step("tarball file list", tarballFindings(readTarballFiles(run, where)));
  if (options.integrity && options.write) io.out(`wrote ${writeIntegrity(io.cwd)}\n`);
  else if (options.integrity) step("plugin integrity list", integrityFindings(io.cwd));
  if (options.record) step("release record", recordFindings(io.cwd));
  if (options.pack !== null) step("tarball against the record", packFindings(packedFiles(options.pack, run, where), readRecord(io.cwd).record));
  for (const finding of findings) io.err(`${finding}\n`);
  if (findings.length === 0 && checked.length > 0) io.out(`ok: ${checked.join(" and ")}\n`);
  return findings.length === 0 ? EXIT.ok : EXIT.findings;
}

export const main = (argv, io, deps = {}) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
