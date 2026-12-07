import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SANDBOX_REPO, startupControl } from "../../tests/helpers/live-guard.mjs";
import { defaultLoginNotice, tokenProblems } from "../../tests/tools/dev/bootstrap.mjs";
import { GateError } from "../../tests/tools/gate/errors.mjs";
import { recordPort } from "../clients/record-port.mjs";
import { namesOf, newRunId } from "./identity.mjs";
import { restCall } from "./rest.mjs";
import { preflightOutcome } from "./rulesets.mjs";
import { liveScenarios } from "./scenarios/index.mjs";
import { openShim } from "./session.mjs";
import { liveShapes } from "./shapes.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const EXIT = Object.freeze({ ok: 0, failed: 1, notRun: 3, usage: 64 });
export const SECTION = "e2e-live";
export const USAGE = "usage: npm run e2e:live";
const TOKEN_STOP = "The live run did not start: a token read failed, so no call reached the sandbox repository.";
const GUARD_ENTRY = "the live-guard stopped no call during the scenarios";
const NO_SCENARIO = Object.freeze({ name: "live scenarios", notRun: "no live scenario is registered" });
export const PREFLIGHT = "sandbox: the rulesets hold the rules the merge steps need, and the token has no Actions write";
const PREFLIGHT_STOP = "No scenario ran: the sandbox is not as the merge steps need it, so nothing was written or merged.";

const firstLine = (text) => text.trim().split("\n")[0].slice(0, 200) || "no output";
const failedChecks = (outcome) => outcome.checks.filter((found) => !found.ok);

function prerequisites({ deps, env, err }) {
  const record = deps.record ?? recordPort({ cwd: ROOT, env });
  record.guard();
  const problems = (deps.tokenProblems ?? tokenProblems)({ cwd: deps.cwd ?? ROOT, env, gh: deps.tokenGh });
  const warning = (deps.defaultLoginNotice ?? defaultLoginNotice)({ cwd: deps.cwd ?? ROOT, env, gh: deps.tokenGh });
  for (const problem of problems) err(`${problem}\n`);
  if (warning !== null) err(`${warning}\n`);
  if (problems.length === 0) return { record };
  err(`${TOKEN_STOP}\n`);
  return { exit: EXIT.notRun };
}

function defaultBranchOf(text) {
  try {
    return JSON.parse(text).default_branch ?? null;
  } catch {
    return null;
  }
}

function prepare({ session, err }) {
  const control = startupControl(session.runGh);
  if (!control.ok) {
    err(`${control.reason}\n`);
    return { exit: control.exit };
  }
  const sandbox = session.runGh(["api", `repos/${SANDBOX_REPO}`]);
  if (sandbox.status === 0) return { defaultBranch: defaultBranchOf(sandbox.stdout) };
  err(`The sandbox repository ${SANDBOX_REPO} could not be read: ${firstLine(sandbox.stderr)}\n`);
  return { exit: EXIT.notRun };
}

async function attempt(scenario, context) {
  try {
    return await scenario.run(context);
  } catch (error) {
    return { checks: [{ name: "the scenario ran", ok: false, detail: error.message }] };
  }
}

function entryOf(name, outcome) {
  if (outcome.unavailable !== undefined) return { name, notRun: `unavailable: ${outcome.unavailable}` };
  return { name, total: outcome.checks.length, failed: failedChecks(outcome).length, skipped: 0 };
}

function printOutcome(out, name, outcome) {
  if (outcome.unavailable !== undefined) {
    out(`${name}: unavailable: ${outcome.unavailable}\n`);
    return;
  }
  out(`${name}: ${failedChecks(outcome).length === 0 ? "passed" : "failed"}\n`);
  for (const found of outcome.checks) out(found.ok ? `  ok: ${found.name}\n` : `  FAIL: ${found.name}${found.detail ? `: ${found.detail}` : ""}\n`);
}

function guardEntry({ session, before, out }) {
  const stopped = session.decisions().slice(before).filter((call) => call.decision === "abort");
  for (const call of stopped) out(`  FAIL: the guard stopped ${call.argv.join(" ")}: ${call.reason}\n`);
  return { name: GUARD_ENTRY, total: 1, failed: stopped.length > 0 ? 1 : 0, skipped: 0 };
}

function exitCodeOf(entries) {
  if (entries.some((entry) => entry.failed > 0)) return EXIT.failed;
  return entries.some((entry) => entry.notRun !== undefined) ? EXIT.notRun : EXIT.ok;
}

function finish({ record, entries, out }) {
  out(`record: ${record.write(SECTION, entries).path}\n`);
  return exitCodeOf(entries);
}

async function play(scenario, context, out) {
  const outcome = await attempt(scenario, context);
  printOutcome(out, scenario.name, outcome);
  return entryOf(scenario.name, outcome);
}

async function execute({ session, record, scenarios, env, out, preflight }) {
  if (scenarios.length === 0) return finish({ record, entries: [NO_SCENARIO], out });
  const before = session.decisions().length;
  const context = { gh: session.runGh, sandbox: SANDBOX_REPO, env };
  const entries = [await play(preflight, context, out)];
  if (entries[0].failed > 0) out(`${PREFLIGHT_STOP}\n`);
  else for (const scenario of scenarios) entries.push(await play(scenario, context, out));
  entries.push(guardEntry({ session, before, out }));
  return finish({ record, entries, out });
}

function refused(error, err) {
  if (!(error instanceof GateError)) throw error;
  err(`${error.message}\n`);
  return EXIT.notRun;
}

export async function main(argv, deps = {}) {
  const env = deps.env ?? process.env;
  const out = deps.out ?? ((text) => process.stdout.write(text));
  const err = deps.err ?? ((text) => process.stderr.write(text));
  if (argv.length > 0) {
    err(`${USAGE}\n`);
    return EXIT.usage;
  }
  let ready;
  try {
    ready = prerequisites({ deps, env, err });
  } catch (error) {
    return refused(error, err);
  }
  if (ready.exit !== undefined) return ready.exit;
  const names = namesOf(deps.runId ?? newRunId());
  const session = (deps.openShim ?? openShim)({ env, shapes: liveShapes(names.runId) });
  if (session.problem !== undefined) {
    err(`${session.problem}\n`);
    return EXIT.notRun;
  }
  try {
    const prepared = prepare({ session, err });
    if (prepared.exit !== undefined) return prepared.exit;
    const preflight = { name: PREFLIGHT, run: ({ gh }) => (deps.preflight ?? preflightOutcome)({ call: restCall(gh), defaultBranch: prepared.defaultBranch }) };
    return await execute({ session, record: ready.record, scenarios: deps.scenarios ?? liveScenarios(names), env, out, preflight });
  } finally {
    session.close();
  }
}

const startedHere = process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (startedHere) process.exitCode = await main(process.argv.slice(2));
