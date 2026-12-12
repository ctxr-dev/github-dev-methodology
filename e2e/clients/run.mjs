import { realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLIENT_NAMES, UNKNOWN_CLIENT, clientAncestor, firstRecordPs } from "../../tests/tools/gate/client-ancestor.mjs";
import { GateError } from "../../tests/tools/gate/errors.mjs";
import { proveClient } from "./prove.mjs";
import { recordPort } from "./record-port.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const EXIT = Object.freeze({ ok: 0, failed: 1, notRun: 3, usage: 64 });
export const SECTION = "e2e-clients";
export const USAGE = "usage: node e2e/clients/run.mjs [--clients claude,codex,omp]";
export const refusalLine = (command) => `This command starts real clients, and the evals use real model calls on your account, so you start it and an agent does not. Run the same command yourself in a terminal: ${command}`;

export function typedCommand(argv, env) {
  const rest = argv.join(" ");
  if (env.npm_lifecycle_event === "e2e:clients") return rest === "" ? "npm run e2e:clients" : `npm run e2e:clients -- ${rest}`;
  return rest === "" ? "node e2e/clients/run.mjs" : `node e2e/clients/run.mjs ${rest}`;
}

export function parseArgs(argv) {
  if (argv.length === 0) return { clients: [...CLIENT_NAMES] };
  if (argv.length !== 2 || argv[0] !== "--clients") return null;
  const clients = [...new Set(argv[1].split(","))];
  return clients.every((client) => CLIENT_NAMES.includes(client)) ? { clients } : null;
}

function ancestry(deps) {
  const ps = "ps" in deps ? deps.ps : firstRecordPs();
  return ps === null ? UNKNOWN_CLIENT : (deps.ancestor ?? clientAncestor)({ ps });
}

async function attempt({ client, prove, root, env }) {
  try {
    return await prove({ client, root, env });
  } catch (error) {
    return { client, checks: [{ name: "the proof ran", ok: false, detail: String(error?.message ?? error) }] };
  }
}

const failedCount = (outcome) => outcome.checks.filter((check) => !check.ok).length;

function entryOf(outcome) {
  if (outcome.blocker !== undefined) return { name: outcome.client, notRun: outcome.blocker };
  return { name: outcome.client, total: outcome.checks.length, failed: failedCount(outcome), skipped: 0 };
}

function show(out, outcome) {
  out(`${outcome.client}${outcome.version === undefined ? "" : ` (${outcome.version})`}: ${failedCount(outcome) === 0 ? "passed" : "failed"}\n`);
  for (const check of outcome.checks) out(check.ok ? `  ok: ${check.name}\n` : `  FAIL: ${check.name}${check.detail === undefined ? "" : `: ${check.detail}`}\n`);
  for (const record of outcome.records ?? []) out(`  record: ${JSON.stringify(record)}\n`);
}

function exitCodeOf(outcomes) {
  if (outcomes.some((outcome) => outcome.blocker === undefined && failedCount(outcome) > 0)) return EXIT.failed;
  return outcomes.some((outcome) => outcome.blocker !== undefined) ? EXIT.notRun : EXIT.ok;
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

export async function main(argv, deps = {}) {
  const out = deps.out ?? ((text) => process.stdout.write(text));
  const err = deps.err ?? ((text) => process.stderr.write(text));
  const env = deps.env ?? process.env;
  const options = parseArgs(argv);
  if (options === null) {
    err(`${USAGE}\n`);
    return EXIT.usage;
  }
  const found = ancestry(deps);
  if (found !== null) {
    err(`${refusalLine(typedCommand(argv, env))}\n`);
    if (found === UNKNOWN_CLIENT) err("The process ancestry could not be read, so a client cannot be ruled out.\n");
    return EXIT.notRun;
  }
  const root = deps.root ?? ROOT;
  const record = openRecord({ deps, root, env, err });
  if (record === null) return EXIT.notRun;
  const outcomes = [];
  for (const client of options.clients) {
    const outcome = await attempt({ client, prove: deps.prove ?? proveClient, root, env });
    if (outcome.blocker === undefined) show(out, outcome);
    else err(`skipped ${client}: ${outcome.blocker}. A skipped client is never green.\n`);
    outcomes.push(outcome);
  }
  out(`record: ${record.write(SECTION, outcomes.map(entryOf)).path}\n`);
  return exitCodeOf(outcomes);
}

const startedHere = process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (startedHere) process.exitCode = await main(process.argv.slice(2));
