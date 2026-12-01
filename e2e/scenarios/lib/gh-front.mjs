import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { runFakeGh } from "../../../tests/helpers/fake-gh/cli.mjs";
import { CALL_ENV } from "./dispatch-stamp.mjs";

const JQ_FLAGS = ["--jq", "-q"];
const FIELD_PATH = /^\.[A-Za-z_][\w]*(?:\.[A-Za-z_][\w]*)*$/;
const STATUS_LINE = /^HTTP\/\S+\s+(\d{3})/;
const HELP_FLAGS = ["--help", "-h"];
const HELP_DIR = new URL("../../../tests/fixtures/e2e/gh-help/", import.meta.url);
const COMMAND_NAME = /^[a-z]+(?:-[a-z]+)*$/;

export function recordedHelp(argv) {
  if (!argv.some((arg) => HELP_FLAGS.includes(arg))) return null;
  const name = argv.filter((arg) => !arg.startsWith("-")).join("-");
  const path = new URL(`${name}.txt`, HELP_DIR);
  return COMMAND_NAME.test(name) && existsSync(path) ? readFileSync(path, "utf8") : null;
}

export function splitJq(argv) {
  const rest = [];
  let expression = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const inline = /^--jq=(.*)$/.exec(arg);
    if (inline !== null) expression = inline[1];
    else if (JQ_FLAGS.includes(arg) && index + 1 < argv.length) expression = argv[++index];
    else rest.push(arg);
  }
  return { rest, expression };
}

export function applyJq(expression, text) {
  if (!FIELD_PATH.test(expression)) throw new Error(`the e2e gh front reads only plain field paths in --jq, not "${expression}"`);
  let value = JSON.parse(text);
  for (const key of expression.slice(1).split(".")) value = value?.[key] ?? null;
  return typeof value === "string" ? `${value}\n` : `${JSON.stringify(value)}\n`;
}

function describe(argv, stdin) {
  let operation = null;
  let write = false;
  const method = argv.includes("-X") ? argv[argv.indexOf("-X") + 1].toUpperCase() : "GET";
  try {
    const body = JSON.parse(stdin);
    if (typeof body.query === "string") {
      operation = /(?:query|mutation)\s+(\w+)/.exec(body.query)?.[1] ?? null;
      write = /\bmutation\b/.test(body.query);
    }
  } catch {
    operation = null;
  }
  return { operation, write: write || (method !== "GET" && operation === null), method };
}

function record(path, entry) {
  if (path) appendFileSync(path, `${JSON.stringify(entry)}\n`);
}

export async function runFront({ argv, env, cwd, stdin, readFile }) {
  const { rest, expression } = splitJq(argv);
  const help = recordedHelp(rest);
  if (help !== null) return { stdout: help, stderr: "", exit: 0 };
  const started = Date.now();
  const handlersDir = env.FAKE_GH_HANDLERS ?? new URL("../../../tests/helpers/fake-gh/handlers/", import.meta.url).pathname;
  const result = await runFakeGh({ argv: rest, env, cwd, stdin, readFile, handlersDir });
  const status = STATUS_LINE.exec(result.stdout)?.[1] ?? null;
  record(env.E2E_GH_TIMING, { pid: process.pid, call: env[CALL_ENV] ?? null, start: started, end: Date.now(), argv: rest.join(" "), ...describe(rest, stdin), status: status === null ? null : Number(status), exit: result.exit });
  if (expression === null || result.exit !== 0) return result;
  try {
    return { ...result, stdout: applyJq(expression, result.stdout) };
  } catch (error) {
    return { stdout: "", stderr: `${error.message}\n`, exit: 1 };
  }
}

const entered = process.argv[1] !== undefined && new URL(`file://${process.argv[1]}`).pathname === new URL(import.meta.url).pathname;

if (entered) {
  const argv = process.argv.slice(2);
  const readsStdin = argv.some((arg, index) => (arg === "-" && argv[index - 1] === "--input") || arg === "--input=-" || arg.endsWith("=@-"));
  const result = await runFront({ argv, env: process.env, cwd: process.cwd(), stdin: readsStdin ? readFileSync(0, "utf8") : "", readFile: (path) => readFileSync(path, "utf8") });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.exit;
}
