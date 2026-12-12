import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { recordPort } from "../e2e/clients/record-port.mjs";
import { CLIENT_NAMES, UNKNOWN_CLIENT, clientAncestor, firstRecordPs } from "../tests/tools/gate/client-ancestor.mjs";
import { GateError } from "../tests/tools/gate/errors.mjs";
import { allRuns } from "./cases/catalogue.mjs";
import { controlSucceeded, gradeRun, tallyBars, tallyControls } from "./cases/judge.mjs";
import { LIMITS, buildReport, digestOf, writeRaw, writeRecord } from "./cases/record.mjs";
import { judgeControl, statusOf } from "./graders/bars.mjs";
import { runNoModelControls } from "./graders/controls.mjs";
import { NO_TOKENS, addTokens } from "./graders/transcript.mjs";
import { dryRun } from "./starter/dry.mjs";
import { createStarter } from "./starter/index.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const EXIT = Object.freeze({ ok: 0, failed: 1, notRun: 3, usage: 64 });
export const SECTION = "evals";
export const USAGE = "usage: node evals/run.mjs --model <client>=<model> [--model <client>=<model> ...] [--clients claude,codex,omp]";
export const refusalLine = (command) => `This command starts real clients, and the evals use real model calls on your account, so you start it and an agent does not. Run the same command yourself in a terminal: ${command}`;

export function typedCommand(argv, env) {
  const rest = argv.join(" ");
  if (env.npm_lifecycle_event === "evals") return rest === "" ? "npm run evals" : `npm run evals -- ${rest}`;
  return rest === "" ? "node evals/run.mjs" : `node evals/run.mjs ${rest}`;
}

function modelOf(value) {
  const at = value.indexOf("=");
  return at < 1 || at === value.length - 1 ? null : [value.slice(0, at), value.slice(at + 1)];
}

export function parseArgs(argv) {
  const parsed = { clients: [...CLIENT_NAMES], models: {} };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--dry") {
      parsed.dry = true;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined) return null;
    index += 1;
    if (argv[index - 1] === "--clients") parsed.clients = [...new Set(value.split(","))];
    else if (argv[index - 1] === "--model") {
      const pair = modelOf(value);
      if (pair === null || !CLIENT_NAMES.includes(pair[0])) return null;
      parsed.models[pair[0]] = pair[1];
    } else return null;
  }
  return parsed.clients.every((client) => CLIENT_NAMES.includes(client)) ? parsed : null;
}

function ancestry(deps) {
  const ps = "ps" in deps ? deps.ps : firstRecordPs();
  return ps === null ? UNKNOWN_CLIENT : (deps.ancestor ?? clientAncestor)({ ps });
}

async function playClient({ client, model, runner, plan }) {
  const preflight = await runner.preflight({ client, model });
  if (preflight.ok !== true) return { blocker: preflight.blocker };
  const results = [];
  const raws = [];
  let tokens = NO_TOKENS;
  for (const run of plan) {
    const seen = await runner.observe(run, { client, model });
    const graded = run.role === "bar" ? gradeRun(run, seen.observation) : { succeeded: controlSucceeded(run, seen.observation) };
    results.push({ run, ...graded });
    raws.push([run.id, seen.raw]);
    tokens = addTokens(tokens, seen.tokens ?? NO_TOKENS);
  }
  return { results, raws, tokens, version: preflight.version ?? null };
}

async function attempt({ client, options, runner, plan }) {
  const model = options.models[client];
  if (model === undefined) return { client, blocker: `no model is pinned for ${client}: pass --model ${client}=<model>` };
  try {
    return { client, model, ...(await playClient({ client, model, runner, plan })) };
  } catch (error) {
    return { client, model, blocker: String(error?.message ?? error) };
  }
}

function judged(played) {
  const bars = tallyBars(played.results);
  const modelFree = Object.entries(runNoModelControls()).map(([id, counts]) => judgeControl(id, counts));
  const controls = [...tallyControls(played.results), ...modelFree];
  return { bars, controls, status: statusOf({ bars, controls }) };
}

function saveRecord({ played, verdict, deps, date, digest }) {
  const report = buildReport({ date, client: played.client, model: played.model, version: played.version, digest, status: verdict.status, bars: verdict.bars, controls: verdict.controls, tokens: played.tokens, results: played.results });
  const root = deps.root ?? ROOT;
  const record = writeRecord({ dir: deps.recordsDir ?? join(root, "evals", "records"), report });
  writeRaw({ dir: deps.rawDir ?? join(root, "evals", "raw"), report, raws: played.raws });
  return record;
}

function show(out, played, verdict) {
  out(`${played.client} (${played.model}): ${verdict.status}\n`);
  for (const bar of verdict.bars) out(`  ${bar.line}\n`);
  for (const control of verdict.controls) out(`  ${control.line}\n`);
  const { input, output, cacheRead, cacheWrite, costUsd } = played.tokens;
  out(`  tokens: input ${input}, output ${output}, cache read ${cacheRead}, cache write ${cacheWrite}, cost ${costUsd} USD\n`);
}

function entryOf(outcome) {
  if (outcome.blocker !== undefined) return { name: outcome.client, notRun: outcome.blocker };
  const { bars, controls, status } = outcome.verdict;
  const judgements = [...bars.map((bar) => bar.met), ...controls.map((control) => control.passed)];
  const failed = judgements.filter((held) => !held).length;
  return { name: outcome.client, total: judgements.length, failed: status === "met" ? 0 : Math.max(failed, 1), skipped: 0 };
}

function openRecord({ deps, root, env, err }) {
  try {
    const record = deps.record ?? recordPort({ cwd: root, env });
    record.guard();
    return record;
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    err(`${error.message}\n`);
    return null;
  }
}

function exitCodeOf(outcomes) {
  if (outcomes.some((outcome) => outcome.verdict?.status === "failed")) return EXIT.failed;
  return outcomes.some((outcome) => outcome.blocker !== undefined || outcome.verdict.status === "invalid") ? EXIT.notRun : EXIT.ok;
}

export async function main(argv, deps = {}) {
  const out = deps.out ?? ((text) => process.stdout.write(text));
  const err = deps.err ?? ((text) => process.stderr.write(text));
  const options = parseArgs(argv);
  if (options === null) {
    err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const runner = deps.runner ?? createStarter({ env: deps.env ?? process.env, home: deps.home });
  const plan = deps.plan ?? allRuns();
  if (options.dry === true) return (await dryRun({ clients: options.clients, models: options.models, runner, plan, out })) ? EXIT.ok : EXIT.notRun;
  const found = ancestry(deps);
  if (found !== null) {
    err(`${refusalLine(typedCommand(argv, deps.env ?? process.env))}\n`);
    if (found === UNKNOWN_CLIENT) err("The process ancestry could not be read, so a client cannot be ruled out.\n");
    return EXIT.notRun;
  }
  const root = deps.root ?? ROOT;
  const record = openRecord({ deps, root, env: deps.env ?? process.env, err });
  if (record === null) return EXIT.notRun;
  const date = (deps.now ?? (() => new Date()))().toISOString().slice(0, 10);
  const digest = digestOf(root);
  const outcomes = [];
  for (const client of options.clients) {
    const played = await attempt({ client, options, runner, plan });
    if (played.blocker !== undefined) {
      err(`skipped ${client}: ${played.blocker}. A skipped client is never green.\n`);
      outcomes.push(played);
      continue;
    }
    const verdict = judged(played);
    show(out, played, verdict);
    outcomes.push({ ...played, verdict });
  }
  out(`evidence: ${record.write(SECTION, outcomes.map(entryOf)).path}\n`);
  for (const { verdict, ...played } of outcomes.filter((outcome) => outcome.blocker === undefined)) {
    out(`  record: ${saveRecord({ played, verdict, deps, date, digest })}\n`);
  }
  out(`${LIMITS}\n`);
  return exitCodeOf(outcomes);
}

const startedHere = process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (startedHere) process.exitCode = await main(process.argv.slice(2));
