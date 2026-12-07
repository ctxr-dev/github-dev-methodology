#!/usr/bin/env node
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { productionContext } from "./bootstrap.mjs";
import { EXIT, EXIT_MEANINGS, createOutput, envelope, installMasker, printThrown } from "./core/output.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WORD = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const MAX_WORDS = 3;

export const COMMANDS_DIR = join(HERE, "commands");
export const GLOBAL_FLAGS = Object.freeze({ json: "--json", help: "--help", fast: "--fast" });
const spelled = (name) => name.replace("-", " ");

export function parseArgv(argv) {
  const flags = { json: false, help: false, fast: false };
  const args = [];
  for (const arg of argv) {
    if (arg === GLOBAL_FLAGS.json) flags.json = true;
    else if (arg === GLOBAL_FLAGS.help || arg === "-h") flags.help = true;
    else if (arg === GLOBAL_FLAGS.fast) flags.fast = true;
    else args.push(arg);
  }
  const words = [];
  for (const arg of args) {
    if (words.length === MAX_WORDS || !WORD.test(arg)) break;
    words.push(arg);
  }
  return { flags, args, words };
}

export function findCommand(commandsDir, words) {
  for (let used = words.length; used >= 1; used -= 1) {
    const name = words.slice(0, used).join("-");
    const file = join(commandsDir, `${name}.mjs`);
    if (existsSync(file)) return { name, file, used };
  }
  return null;
}

export async function loadCommand(file) {
  const loaded = await import(pathToFileURL(file).href);
  if (typeof loaded.run !== "function" || typeof loaded.meta?.description !== "string") throw new Error(`calmer: ${file} must export meta.description and run`);
  return loaded;
}

export async function listCommands(commandsDir) {
  if (!existsSync(commandsDir)) return [];
  const names = readdirSync(commandsDir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".mjs")).map((entry) => entry.name.slice(0, -4)).sort();
  const rows = [];
  for (const name of names) rows.push({ name: spelled(name), description: (await loadCommand(join(commandsDir, `${name}.mjs`))).meta.description });
  return rows;
}

async function loadDefaultMasker() {
  try {
    const loaded = await import("./core/secrets/index.mjs");
    return typeof loaded.mask === "function" ? loaded : null;
  } catch (error) {
    if (error?.code === "ERR_MODULE_NOT_FOUND") return null;
    throw error;
  }
}

async function finish(result, flags, output) {
  const outcome = typeof result === "number" ? { exit: result } : { exit: EXIT.ok, ...result };
  if (flags.json) {
    const failed = outcome.exit !== EXIT.ok;
    const given = outcome.errors ?? [];
    const errors = failed && given.length === 0 ? [{ message: EXIT_MEANINGS[outcome.exit] ?? "failed", exit: outcome.exit }] : given;
    await output.json(envelope({ ok: !failed, data: outcome.data ?? null, warnings: outcome.warnings ?? [], errors }));
  } else if (outcome.lines) await output.lines(outcome.lines);
  return outcome.exit;
}

async function printHelp(commandsDir, output, exit) {
  await output.line("usage: calmer <command> [arguments] [--json]");
  for (const row of await listCommands(commandsDir)) await output.line(`  ${row.name}: ${row.description}`);
  return exit;
}

async function dispatch({ parsed, commandsDir, output, makeContext }) {
  if (parsed.words.length === 0) return printHelp(commandsDir, output, parsed.flags.help ? EXIT.ok : EXIT.usage);
  const found = findCommand(commandsDir, parsed.words);
  if (found === null) {
    await output.errorLine(`calmer: unknown command "${parsed.words.join(" ")}". Run calmer --help.`);
    return EXIT.usage;
  }
  const command = await loadCommand(found.file);
  if (parsed.flags.help) {
    await output.line(`${spelled(found.name)}: ${command.meta.description}`);
    if (command.meta.usage) await output.line(`usage: ${command.meta.usage}`);
    return EXIT.ok;
  }
  const args = parsed.args.slice(found.used);
  const ctx = await makeContext({ output, flags: parsed.flags, args });
  return finish(await command.run(args, ctx), parsed.flags, output);
}

export async function main(argv, { commandsDir = COMMANDS_DIR, output = createOutput(), loadMasker = loadDefaultMasker, makeContext = (base) => base } = {}) {
  try {
    const masker = await loadMasker();
    if (masker !== null) installMasker(masker);
    return await dispatch({ parsed: parseArgv(argv), commandsDir, output, makeContext });
  } catch (error) {
    return await printThrown(error, output);
  }
}

export function installCrashHandlers({ proc = process, output }) {
  const report = (error) => printThrown(error, output).then(
    (exit) => proc.exit(exit),
    () => proc.exit(EXIT.error),
  );
  proc.on("uncaughtException", report);
  proc.on("unhandledRejection", report);
  return () => {
    proc.off("uncaughtException", report);
    proc.off("unhandledRejection", report);
  };
}

const startedHere = process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (startedHere) {
  process.umask(0o077);
  const output = createOutput();
  installCrashHandlers({ output });
  main(process.argv.slice(2), { output, makeContext: productionContext() }).then((exit) => {
    process.exitCode = exit;
  });
}
