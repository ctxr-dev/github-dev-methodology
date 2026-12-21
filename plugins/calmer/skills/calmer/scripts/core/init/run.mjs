import { readSync } from "node:fs";
import { join } from "node:path";
import { isatty } from "node:tty";
import { ASSETS_DIR, configContext } from "../config/context.mjs";
import { failureResult } from "../config/failure.mjs";
import { usageError } from "../config/layers.mjs";
import { ACCOUNT_LINE } from "../doctor/records.mjs";
import { createFsAtomic, loadSinks } from "../fs-atomic.mjs";
import { EXIT } from "../output.mjs";
import { accountFolder, defaultHome } from "../paths.mjs";
import { answersResult, applyStored, declineResult } from "./apply.mjs";
import { loadCopy } from "./copy.mjs";
import { establishHome } from "./home.mjs";
import { readHostFacts } from "./host-facts.mjs";
import { menuResult, questionsResult } from "./menu.mjs";
import { askedCategories, readSuggestions } from "./reviewer-suggest.mjs";
import { firstRecordPs, probeAncestor, recordGitConfig, recordTools } from "./records.mjs";
import { chooseScope, initState } from "./state.mjs";
import { establishWorktreesRoot } from "./worktrees-root.mjs";

export const INIT_USAGE = "calmer init [--layer global|org|repo] [--menu | --categories <ids> --questions | --answers <json> | --decline | --apply <preview-id>] [--limit <n>]";
const VALUE_FLAGS = Object.freeze(["layer", "categories", "answers", "apply", "limit"]);
const SWITCHES = Object.freeze(["menu", "questions", "decline"]);
const ACTIONS = Object.freeze(["menu", "questions", "decline", "answers", "apply"]);
const DEFAULT_LIMIT = 4;
const MIN_LIMIT = 3;

function checkCombination(parsed) {
  const given = ACTIONS.filter((name) => parsed.switches.has(name) || parsed[name] !== undefined);
  if (given.length > 1) throw usageError(`calmer init: use one of --${given.join(", --")} at a time. usage: ${INIT_USAGE}`);
  if (parsed.switches.has("questions") !== (parsed.categories !== undefined)) throw usageError(`calmer init: --categories and --questions go together. usage: ${INIT_USAGE}`);
  const limit = Number(parsed.limit);
  if (!Number.isInteger(limit) || limit < MIN_LIMIT) throw usageError(`calmer init: --limit must be a whole number of at least ${MIN_LIMIT}`);
  parsed.limit = limit;
}

export function parseInitArgs(args) {
  const parsed = { switches: new Set(), limit: DEFAULT_LIMIT };
  for (let index = 0; index < args.length; index += 1) {
    const name = args[index].startsWith("--") ? args[index].slice(2) : null;
    if (SWITCHES.includes(name)) parsed.switches.add(name);
    else if (VALUE_FLAGS.includes(name)) {
      if (args[index + 1] === undefined) throw usageError(`calmer init: --${name} needs a value. usage: ${INIT_USAGE}`);
      parsed[name] = args[index + 1];
      index += 1;
    } else throw usageError(`calmer init: unexpected "${args[index]}". usage: ${INIT_USAGE}`);
  }
  checkCombination(parsed);
  return parsed;
}

function readTerminalLine() {
  const byte = Buffer.alloc(1);
  let text = "";
  try {
    while (readSync(0, byte, 0, 1, null) === 1 && byte[0] !== 10) text += String.fromCharCode(byte[0]);
  } catch {
    return "";
  }
  return text;
}

const askYesNo = (output) => async (question) => {
  await output?.errorLine(question);
  return /^y(es)?$/i.test(readTerminalLine().trim());
};

const askFolder = (output) => async (question) => {
  if (!isatty(0)) return "";
  await output?.errorLine(question);
  return readTerminalLine().trim();
};

function detectAncestor({ account, env, candidates, roots, probe = probeAncestor }) {
  const first = firstRecordPs({ candidates, pathValue: env.PATH ?? "", roots });
  return first === null ? null : probe({ home: defaultHome(account), env, psPath: first.path });
}

function accountOf(ctx) {
  if (ctx.account !== undefined) return ctx.account;
  try {
    return accountFolder();
  } catch {
    return null;
  }
}

async function prepare(ctx) {
  const account = accountOf(ctx);
  if (account === null) return { stop: { exit: EXIT.needsUser, lines: [ACCOUNT_LINE], errors: [{ message: ACCOUNT_LINE }] } };
  const env = ctx.env ?? process.env;
  const isTerminal = ctx.isTerminal ?? (isatty(0) && isatty(1));
  const atomic = ctx.atomic ?? createFsAtomic({ sinks: loadSinks(join(ASSETS_DIR, "sinks")) });
  const ancestor = ctx.ancestor !== undefined ? ctx.ancestor : detectAncestor({ account, env, ...ctx.recordOptions });
  const home = await establishHome({ account, env, isTerminal, ancestor, atomic, ask: ctx.ask ?? askYesNo(ctx.output) });
  if (home.status === "refused" || home.status === "declined") return { stop: { exit: EXIT.needsUser, lines: home.lines, errors: home.lines.map((message) => ({ message })) } };
  const lines = home.status === "written" || home.status === "migrated" ? [`Calmer keeps its settings in ${home.home}.`] : [];
  const recording = isTerminal && ancestor === null;
  const records = recording ? await recordTools({ home: home.home, env, atomic, ...ctx.recordOptions }) : { lines: [] };
  const context = configContext({ ...ctx, home: home.home, atomic });
  if (recording) await recordGitConfig(context);
  const worktrees = await establishWorktreesRoot({ account, home: home.home, isTerminal, ancestor, askRoot: ctx.askRoot ?? askFolder(ctx.output), atomic, registry: context.registry });
  const inputs = { account, facts: ctx.facts ?? {}, governanceOf: () => ctx.governance, transportOf: () => ctx.transport, processEnv: env, scriptPath: ctx.scriptPath, template: ctx.template, repoRoot: ctx.repoRoot, skillFiles: ctx.skillFiles ?? [] };
  return { lines: [...lines, ...worktrees.lines], warnings: records.lines, env: { ...context, ...inputs } };
}

async function act(parsed, env) {
  if (parsed.apply !== undefined) return applyStored(parsed.apply, env);
  const base = initState(env, { scope: chooseScope(parsed.layer, env.identity), copy: loadCopy(ASSETS_DIR) });
  if (parsed.switches.has("decline")) return declineResult(env, base);
  const hosted = await readHostFacts(base, env.governanceOf);
  const suggested = await readSuggestions(base, env.governanceOf, askedCategories(parsed));
  const state = { ...base, facts: { ...hosted.facts, ...base.facts }, suggestions: suggested.suggestions };
  const warnings = [...hosted.warnings, ...suggested.warnings];
  const result = await choose(parsed, env, state);
  return { ...result, lines: [...warnings, ...(result.lines ?? [])], warnings: [...warnings, ...(result.warnings ?? [])] };
}

function choose(parsed, env, state) {
  if (parsed.answers !== undefined) return answersResult(parsed.answers, env, state);
  if (parsed.switches.has("questions")) return questionsResult(state, parsed.categories);
  return menuResult(state, parsed.limit);
}

export async function runInit(args, ctx = {}) {
  try {
    const parsed = parseInitArgs(args);
    const setup = await prepare(ctx);
    if (setup.stop !== undefined) return setup.stop;
    const result = await act(parsed, setup.env);
    return { ...result, lines: [...setup.lines, ...setup.warnings, ...(result.lines ?? [])], warnings: [...setup.warnings, ...(result.warnings ?? [])] };
  } catch (error) {
    return failureResult(error);
  }
}
