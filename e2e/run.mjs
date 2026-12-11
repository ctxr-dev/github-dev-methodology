import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { spec } from "node:test/reporters";
import { fileURLToPath } from "node:url";

export const SCENARIO_DIR = join(dirname(fileURLToPath(import.meta.url)), "scenarios");
export const CONTRIBUTE_DIR = join(dirname(fileURLToPath(import.meta.url)), "contribute");
const FOLDERS = Object.freeze({ scenarios: SCENARIO_DIR, contribute: CONTRIBUTE_DIR });
export const EXPECTED_SCENARIOS = 15;
export const EXPECTED_CONTRIBUTE_SCENARIOS = 14;
export const COUNTS_ENV = "E2E_PASSED_COUNTS_FILE";
export const EXIT = Object.freeze({ ok: 0, failed: 1, usage: 64 });
export const USAGE = "usage: node e2e/run.mjs [--dir <scenario folder>] [--only <numbers>]";

const SCENARIO_FILE = /^(\d{2})-[a-z0-9-]+\.scenario\.mjs$/;
const MAX_CONCURRENCY = 4;
const REPORTER = fileURLToPath(import.meta.url);
const TEST_TIMEOUT_MS = 600_000;

export function listScenarios(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((name) => ({ name, match: SCENARIO_FILE.exec(name) }))
    .filter(({ match }) => match !== null)
    .map(({ name, match }) => ({ number: Number(match[1]), name, path: join(dir, name) }))
    .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));
}

export function completenessProblems(found, expected = EXPECTED_SCENARIOS) {
  const problems = [];
  for (let number = 1; number <= expected; number += 1) {
    const own = found.filter((scenario) => scenario.number === number);
    if (own.length === 0) problems.push(`scenario ${number} has no file`);
    if (own.length > 1) problems.push(`scenario ${number} has ${own.length} files: ${own.map((scenario) => scenario.name).join(", ")}`);
  }
  for (const scenario of found.filter(({ number }) => number < 1 || number > expected)) problems.push(`${scenario.name} is not numbered 1 to ${expected}`);
  return problems;
}

export function parseArgs(argv) {
  const parsed = { dir: null, only: null };
  for (let index = 0; index < argv.length; index += 2) {
    const value = argv[index + 1];
    if (argv[index] === "--dir" && value !== undefined) parsed.dir = resolve(value);
    else if (argv[index] === "--only" && value !== undefined) parsed.only = value.split(",").map(Number);
    else return null;
  }
  if (parsed.only !== null && parsed.only.some((number) => !Number.isInteger(number))) return null;
  return parsed;
}

function withoutTestContext(env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => key !== "NODE_TEST_CONTEXT"));
}

const holdsNone = (dir, found) => (found.length === 0 ? [`${dir} holds no scenario`] : []);

const contributeProblems = (found) => (found.length === 0 ? [] : completenessProblems(found, EXPECTED_CONTRIBUTE_SCENARIOS).map((problem) => `contribute: ${problem}`));

export function hollowProblems(chosen, passed) {
  return chosen
    .filter(({ path }) => (passed.get(realpathSync(path)) ?? 0) < 1)
    .map(({ path, name }) => `${basename(dirname(path))}/${name} ran no test`);
}

function readPassed(file) {
  if (!existsSync(file)) return null;
  try {
    return new Map(Object.entries(JSON.parse(readFileSync(file, "utf8"))).map(([path, count]) => [realpathSync(path), count]));
  } catch {
    return null;
  }
}

function reportHollow(chosen, passed, err) {
  const problems = passed === null ? ["the run left no test counts"] : hollowProblems(chosen, passed);
  for (const problem of problems) err(`e2e: ${problem}\n`);
  return problems.length === 0;
}

async function* withCounts(source, passed) {
  for await (const event of source) {
    if (event.type === "test:summary" && event.data.file !== undefined) passed[event.data.file] = event.data.counts.passed;
    yield event;
  }
}

export default async function* reporter(source) {
  const passed = {};
  yield* Readable.from(withCounts(source, passed)).compose(new spec());
  if (process.env[COUNTS_ENV] !== undefined) writeFileSync(process.env[COUNTS_ENV], JSON.stringify(passed));
}

function selection(parsed, folders) {
  const dir = parsed.dir ?? folders.scenarios;
  const found = listScenarios(dir);
  const complete = parsed.dir === null && parsed.only === null;
  const contribute = complete ? listScenarios(folders.contribute) : [];
  const problems = complete ? [...completenessProblems(found), ...contributeProblems(contribute), ...holdsNone(folders.contribute, contribute)] : holdsNone(dir, found);
  const chosen = parsed.only === null ? found : found.filter(({ number }) => parsed.only.includes(number));
  if (parsed.only !== null && chosen.length !== parsed.only.length) problems.push(`--only names a scenario that has no file: ${parsed.only.join(", ")}`);
  return { chosen: [...chosen, ...contribute], problems };
}

export function main(argv, { out = (text) => process.stdout.write(text), err = (text) => process.stderr.write(text), env = process.env, folders = FOLDERS, spawn = spawnSync } = {}) {
  const parsed = parseArgs(argv);
  if (parsed === null) {
    err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const { chosen, problems } = selection(parsed, folders);
  if (problems.length > 0) {
    for (const problem of problems) err(`e2e: ${problem}\n`);
    return EXIT.failed;
  }
  out(`e2e: running ${chosen.length} scenario file${chosen.length === 1 ? "" : "s"}\n`);
  const concurrency = Math.max(1, Math.min(MAX_CONCURRENCY, availableParallelism()));
  const work = mkdtempSync(join(tmpdir(), "e2e-counts-"));
  const countsFile = join(work, "passed.json");
  const args = ["--test", `--test-concurrency=${concurrency}`, `--test-timeout=${TEST_TIMEOUT_MS}`, `--test-reporter=${REPORTER}`, "--test-reporter-destination=stdout", ...chosen.map(({ path }) => path)];
  const result = spawn(process.execPath, args, { env: { ...withoutTestContext(env), [COUNTS_ENV]: countsFile }, stdio: "inherit" });
  const passed = readPassed(countsFile);
  rmSync(work, { recursive: true, force: true });
  if (result.error) {
    err(`e2e: could not start node: ${result.error.message}\n`);
    return EXIT.failed;
  }
  if (result.status === 0 && !reportHollow(chosen, passed, err)) return EXIT.failed;
  return result.status === 0 ? EXIT.ok : EXIT.failed;
}

const startedHere = process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (startedHere) process.exitCode = main(process.argv.slice(2));
