import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { isatty } from "node:tty";
import { fileURLToPath } from "node:url";
import { CLIENT_NAMES, createExec } from "../core/exec.mjs";
import { createFsAtomic, loadSinks } from "../core/fs-atomic.mjs";
import { EXIT } from "../core/output.mjs";
import { identityOf, repoId } from "../core/identity.mjs";
import { accountFolder, calmerHome } from "../core/paths.mjs";
import { SwitchRefused, writeSwitch } from "../core/switch.mjs";
import { AllowError, addEntry, isRecordId, lifetimeDays, readBlockRecord } from "../core/secrets/allow.mjs";
import { currentMasker } from "../core/output.mjs";
import { scanById } from "../core/secrets/pushscan.mjs";
import { fill, readCopy } from "../core/secrets/status.mjs";

export const meta = {
  description: "allow one value, check a refused push, or switch the secret checks off",
  usage: "calmer secrets allow <id> [--days <n>] | calmer secrets scan <id> | calmer secrets off [--for <duration>]",
  surfaces: "none",
  needs: [],
  canary: { args: ["allow", "zz"] },
};

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA_DIR = join(SKILL, "assets", "data", "secrets");
const SINKS_DIR = join(SKILL, "assets", "sinks");
const LENGTH_IN_PREVIEW = /\((\d+)\)\s*$/;

const refusal = (message, exit = EXIT.needsUser) => ({ exit, errors: [{ message }], lines: [message] });

function option(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

function askLine(output) {
  return async (text) => {
    await output.line(text);
    await output.line("Type YES to allow it, or anything else to keep it hidden:");
    return new Promise((resolve) => {
      const reader = createInterface({ input: process.stdin });
      reader.once("line", (answer) => {
        resolve(answer);
        reader.close();
      });
      reader.once("close", () => resolve(""));
    });
  };
}

function dependencies(ctx = {}) {
  const home = ctx.home ?? calmerHome(accountFolder());
  const atomic = ctx.atomic ?? (home === null ? null : createFsAtomic({ sinks: loadSinks(SINKS_DIR) }));
  return {
    ctx,
    home,
    atomic,
    now: ctx.now ?? Date.now(),
    texts: ctx.texts ?? readCopy(DATA_DIR),
    isTerminal: ctx.isTerminal ?? (isatty(0) && isatty(1)),
    ancestor: ctx.ancestor === undefined ? createExec({ home }).clientAncestor() : ctx.ancestor,
    prompt: ctx.prompt ?? askLine(ctx.output),
  };
}

function question(record, days, texts) {
  const length = LENGTH_IN_PREVIEW.exec(record.preview)?.[1] ?? "an unknown number of";
  return fill(texts.yes, { name: record.rule, length, file: record.file, repo: record.repo, days });
}

async function allow(args, deps) {
  const { home, atomic, now, texts, isTerminal, ancestor, prompt } = deps;
  if (ancestor !== null && CLIENT_NAMES.includes(ancestor)) return refusal(texts.refuseUnderClient);
  if (!isTerminal) return refusal("calmer: secrets allow needs a terminal on standard input and output");
  const id = args[1];
  const record = isRecordId(id) ? readBlockRecord({ home, atomic, id }) : null;
  if (record === null) return refusal("calmer: unknown id", EXIT.error);
  const requested = option(args, "--days");
  const days = requested === undefined ? undefined : Number(requested);
  let lifetime;
  try {
    lifetime = lifetimeDays(days);
  } catch (error) {
    if (error instanceof AllowError) return refusal(error.message, EXIT.usage);
    throw error;
  }
  const answer = await prompt(question(record, lifetime, texts));
  if (String(answer).trim() !== "YES") return { exit: EXIT.ok, lines: ["Nothing was allowed; the value stays hidden."] };
  const entry = await addEntry({ home, atomic, record, days: lifetime, now });
  return { exit: EXIT.ok, lines: [`Allowed ${entry.id} in ${entry.file} of ${entry.repo} until ${entry.expiresAt.slice(0, 10)}.`], data: { id: entry.id, expiresAt: entry.expiresAt } };
}

async function off(args, deps) {
  const { home, atomic, now, isTerminal, ancestor } = deps;
  try {
    const next = await writeSwitch({ home, kind: "secrets", action: "off", duration: option(args, "--for"), now, atomic, ancestor, isTerminal });
    return { exit: EXIT.ok, lines: [`The outbound guard, the push scan, the write guard and the result masking are off until ${next.secrets.until}.`], data: { until: next.secrets.until } };
  } catch (error) {
    if (error instanceof SwitchRefused) return refusal(error.message, EXIT.usage);
    throw error;
  }
}

async function scan(args, deps) {
  const { home, atomic, now, texts, ctx } = deps;
  const exec = ctx.exec ?? createExec({ home });
  const cwd = ctx.cwd ?? process.cwd();
  const root = ctx.root ?? exec.run("git", ["rev-parse", "--show-toplevel"], { cwd }).stdout.trim();
  const repo = ctx.repo ?? repoId(identityOf({ root, originUrl: exec.run("git", ["config", "--get", "remote.origin.url"], { cwd }).stdout.trim() }));
  const done = await scanById({ id: args[1], exec, cwd, masker: ctx.masker ?? currentMasker(), home, atomic, root, repo, texts, allow: ctx.allow ?? null, now });
  return { exit: done.exit === 0 ? EXIT.ok : EXIT.error, lines: done.lines, data: done.data };
}

const VERBS = { allow, off, scan };

export async function run(args, ctx) {
  const verb = VERBS[args[0]];
  if (verb === undefined) return refusal(`calmer: usage: ${meta.usage}`, EXIT.usage);
  const deps = dependencies(ctx);
  if (deps.home === null || deps.atomic === null) return refusal("calmer: calmer is not set up on this machine: run calmer init", EXIT.error);
  return verb(args, deps);
}
