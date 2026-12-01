import { EXIT } from "../output.mjs";
import { DEFAULT_KEY_PATTERN, parseKey } from "../work-key.mjs";
import { createKit } from "./kit.mjs";

export function parseArgs(args, { values = [], switches = [] }) {
  const options = {};
  const positional = [];
  const problems = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (values.includes(arg)) {
      if (index + 1 >= args.length || args[index + 1].startsWith("--")) problems.push(`${arg} needs a value`);
      else options[arg.slice(2)] = args[(index += 1)];
    } else if (switches.includes(arg)) options[arg.slice(2)] = true;
    else if (arg.startsWith("-") && arg !== "-") problems.push(`${arg} is not a flag of this command`);
    else positional.push(arg);
  }
  return { options, positional, problems };
}

export const usageFailure = (...lines) => ({ exit: EXIT.usage, lines, errors: lines.map((message) => ({ message })) });

export function openKit(ctx, usage) {
  if (ctx?.runtime === undefined) return { failure: usageFailure(`usage: ${usage}`) };
  const kit = createKit(ctx.runtime);
  if (kit.repository === null) return { failure: usageFailure("calmer: this folder is not inside the work tree of a repository") };
  return { kit };
}

export function keyOf(raw, kit) {
  const parsed = raw === undefined ? null : parseKey(raw, kit.keyPattern ?? DEFAULT_KEY_PATTERN);
  return parsed === null ? { failure: usageFailure(`calmer: "${raw ?? ""}" is not a work key`) } : { key: parsed.key };
}
