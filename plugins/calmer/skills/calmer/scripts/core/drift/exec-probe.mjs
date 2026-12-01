import { commandAllowed } from "./allowlist.mjs";
import { describeFailures, evaluate, onlyTooOld, onlyUntested } from "./evaluate.mjs";
import { parseVersion } from "./version.mjs";

export const TIMEOUT_MS = 60_000;
const PLACEHOLDER = /\{([a-z_]+)\}/g;
const UNFILLED = /\{[a-z_]+\}/;

export function resolveArgv(argv, vars) {
  return argv.map((word) => word.replace(PLACEHOLDER, (whole, name) => (vars[name] === undefined ? whole : String(vars[name]))));
}

const notChecked = (detail, extra = {}) => ({ status: "unknown", detail, ...extra });

function spawnOnce(argv, { exec, cwd, cache }) {
  const key = `${cwd ?? ""}\u0000${argv.join("\u0000")}`;
  if (cache?.has(key)) return cache.get(key);
  const [tool, ...args] = argv;
  let outcome;
  try {
    outcome = { result: exec.run(tool, args, { timeout: TIMEOUT_MS, ...(cwd === undefined ? {} : { cwd }) }) };
  } catch (error) {
    outcome = { thrown: error };
  }
  cache?.set(key, outcome);
  return outcome;
}

function explainStart(tool, outcome) {
  if (outcome.thrown !== undefined) return outcome.thrown?.name === "ExecRefused" ? `Calmer cannot start ${tool} from here` : `${tool} could not be started`;
  const { result } = outcome;
  if (result.error?.code === "ENOENT") return `${tool} is not installed`;
  if (result.error?.code === "ETIMEDOUT" || result.signal === "SIGTERM") return `${tool} did not answer in time`;
  if (result.error !== null && result.error !== undefined) return `${tool} could not be run`;
  return typeof result.status === "number" ? null : `${tool} was stopped before it answered`;
}

function judge(row, result) {
  const text = `${result.stdout}${result.stderr}`;
  const version = row.expect?.version === undefined ? undefined : (parseVersion(text, row.expect.version.parse) ?? undefined);
  const carried = version === undefined ? {} : { version };
  const failures = evaluate(row.expect ?? {}, { exit: result.status, stdout: result.stdout, stderr: result.stderr });
  if (failures.length === 0) return { status: "ok", ...carried };
  const detail = describeFailures(failures);
  if (onlyTooOld(failures)) return { status: "broken", cause: "too-old", detail, ...carried };
  if (onlyUntested(failures)) return { status: "warn", cause: "untested", detail, ...carried };
  return { status: "broken", cause: "changed", detail, output: text, ...carried };
}

export function runExec(row, { vars = {}, exec, cache } = {}) {
  const needsRepo = (row.needs ?? []).includes("repo");
  if (needsRepo && vars.cwd === undefined) return notChecked("this folder is not inside a repository");
  const argv = resolveArgv(row.run, vars);
  const missing = argv.find((word) => UNFILLED.test(word));
  if (missing !== undefined) return notChecked(`a value is missing for ${missing}`);
  const verdict = commandAllowed(argv);
  if (!verdict.allowed) return notChecked(`refused: ${verdict.why}`, { refused: true });
  const outcome = spawnOnce(argv, { exec, cwd: needsRepo ? vars.cwd : undefined, cache });
  const reason = explainStart(argv[0], outcome);
  return reason === null ? judge(row, outcome.result) : notChecked(reason);
}
