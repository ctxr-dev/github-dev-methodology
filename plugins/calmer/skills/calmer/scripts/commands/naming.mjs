import { createExec } from "../core/exec.mjs";
import { checkNaming, gitRefCheck, previewLines } from "../core/naming/check.mjs";
import { NamingError } from "../core/naming/errors.mjs";
import { answerFor, renderText } from "../core/naming/modes.mjs";
import { ownWorktree } from "../core/naming/own.mjs";
import { findKey } from "../core/naming/parse.mjs";
import { KINDS, NAMES } from "../core/naming/tokens.mjs";
import { EXIT } from "../core/output.mjs";
import { accountFolder, calmerHome } from "../core/paths.mjs";

export const meta = {
  description: "render and check the branch, title and description names",
  usage: "calmer naming <render|check|find-key|own> ...",
  surfaces: "none",
  needs: [],
  hidden: true,
  canary: { args: ["render", "branch", "--key", "ABC-123", "--type", "feat", "--title", "Handle empty password at login"] },
};

const VALUE_FLAGS = new Set([...NAMES, "template", "option", "merge", "key-pattern", "root", "base"]);
const SWITCH_FLAGS = new Set(["key-required", "conventional-branch", "no-key"]);

function parseArgs(args) {
  const positional = [];
  const options = {};
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at];
    const name = arg.slice(2);
    if (!arg.startsWith("--")) positional.push(arg);
    else if (SWITCH_FLAGS.has(name)) options[name] = true;
    else if (VALUE_FLAGS.has(name) && args[at + 1] !== undefined) options[name] = args[(at += 1)];
    else throw new NamingError("usage", `unknown or incomplete option: ${arg}`);
  }
  return { positional, options };
}

function storedFor(kind, options) {
  if (options.option !== undefined) return answerFor(kind, options.option, options.template);
  return options.template === undefined ? undefined : answerFor(kind, "custom", options.template);
}

const valuesOf = (options) => Object.fromEntries(NAMES.filter((name) => options[name] !== undefined).map((name) => [name, options[name]]));

function kindOf(positional) {
  if (!KINDS.includes(positional[0])) throw new NamingError("usage", `name one of: ${KINDS.join(", ")}`);
  return positional[0];
}

function refCheckOf(ctx) {
  if (typeof ctx?.refCheck === "function") return ctx.refCheck;
  const exec = ctx?.exec ?? createExec({ home: calmerHome(accountFolder()) });
  return gitRefCheck((tool, args) => exec.run(tool, args));
}

function renderCommand(positional, options) {
  const kind = kindOf(positional);
  const text = renderText(kind, storedFor(kind, options), valuesOf(options));
  return text === null ? { exit: EXIT.ok, lines: [], data: { mode: "own", text: null } } : { exit: EXIT.ok, lines: [text], data: { mode: "template", text } };
}

function checkCommand(positional, options, ctx) {
  const kind = kindOf(positional);
  const result = checkNaming({
    kind,
    stored: storedFor(kind, options),
    mergeStyle: options.merge ?? null,
    keyPattern: options["key-pattern"],
    keyRequired: options["key-required"] === true,
    conventionalBranch: options["conventional-branch"] === true,
    refCheck: kind === "branch" ? refCheckOf(ctx) : undefined,
  });
  const lines = [...previewLines(result), ...result.warnings.map((warning) => `warning: ${warning}`), ...result.problems.map((problem) => `problem: ${problem}`)];
  return { exit: result.problems.length > 0 ? EXIT.error : EXIT.ok, lines, data: result };
}

function findKeyCommand(positional, options) {
  const found = findKey(positional[0] ?? "", options["key-pattern"]);
  const lines = { none: ["no key"], one: [`key ${found.key} (a hint only)`], ambiguous: [found.message] }[found.state];
  return { exit: found.state === "ambiguous" ? EXIT.needsUser : EXIT.ok, lines, data: found };
}

function ownCommand(options) {
  const plan = ownWorktree({ key: options["no-key"] === true ? null : (options.key ?? null), title: options.title, root: options.root, base: options.base });
  return { exit: EXIT.ok, lines: [plan.contextLine, `git ${plan.args.join(" ")}`], data: plan };
}

export async function run(args, ctx) {
  try {
    const { positional, options } = parseArgs(args);
    const [verb, ...rest] = positional;
    if (verb === "render") return renderCommand(rest, options);
    if (verb === "check") return checkCommand(rest, options, ctx);
    if (verb === "find-key") return findKeyCommand(rest, options);
    if (verb === "own") return ownCommand(options);
    throw new NamingError("usage", "use one of: render, check, find-key, own");
  } catch (error) {
    if (!(error instanceof NamingError)) throw error;
    return { exit: error.code === "usage" ? EXIT.usage : EXIT.error, lines: [error.message], errors: [{ message: error.message }] };
  }
}
