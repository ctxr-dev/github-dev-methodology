import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GateError, exitCodeOf } from "./errors.mjs";

export function processIo() {
  return {
    env: process.env,
    cwd: process.cwd(),
    stdin: () => readFileSync(0, "utf8"),
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  };
}

export function bufferIo({ env = {}, cwd = process.cwd(), stdin = "" } = {}) {
  const out = [];
  const err = [];
  return {
    env,
    cwd,
    stdin: () => stdin,
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    stdout: () => out.join(""),
    stderr: () => err.join(""),
  };
}

export async function guarded(io, work) {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    io.err(`${error.message}\n`);
    return error.code;
  }
}

export async function runMain(metaUrl, main) {
  const entry = process.argv[1];
  if (entry === undefined || pathToFileURL(realpathSync(entry)).href !== metaUrl) return;
  const io = processIo();
  try {
    process.exitCode = await guarded(io, () => main(process.argv.slice(2), io));
  } catch (error) {
    io.err(`${error.message}\n`);
    process.exitCode = exitCodeOf(error);
  }
}
