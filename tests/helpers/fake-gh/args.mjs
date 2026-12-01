export class GhUsageError extends Error {
  constructor(message) {
    super(message);
    this.name = "GhUsageError";
  }
}

const VALUE_OPTIONS = new Map([
  ["-X", "method"], ["--method", "method"],
  ["-f", "rawField"], ["--raw-field", "rawField"],
  ["-F", "field"], ["--field", "field"],
  ["-H", "header"], ["--header", "header"],
  ["--input", "input"], ["--hostname", "hostname"],
]);
const FLAG_OPTIONS = new Map([["-i", "include"], ["--include", "include"], ["--silent", "silent"], ["--paginate", "paginate"]]);
const NOT_COPIED = new Set(["--jq", "-q", "--template", "-t", "--cache", "--verbose", "--preview", "-p", "--slurp"]);

function splitOption(arg) {
  if (arg.startsWith("--")) {
    const equals = arg.indexOf("=");
    return equals < 0 ? [arg, undefined] : [arg.slice(0, equals), arg.slice(equals + 1)];
  }
  return arg.length > 2 ? [arg.slice(0, 2), arg.slice(2)] : [arg, undefined];
}

function readFieldPair(text) {
  const equals = text.indexOf("=");
  if (equals <= 0) throw new GhUsageError(`field "${text}" must be key=value`);
  return { key: text.slice(0, equals), value: text.slice(equals + 1) };
}

export function parseApiArgs(args) {
  const parsed = { include: false, silent: false, paginate: false, method: null, endpoint: null, fields: [], headers: [], input: null, hostname: null };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith("-") || arg === "-") {
      if (parsed.endpoint !== null) throw new GhUsageError(`unexpected argument "${arg}"`);
      parsed.endpoint = arg;
      continue;
    }
    const [flag, attached] = splitOption(arg);
    if (NOT_COPIED.has(flag)) throw new GhUsageError(`fake gh does not copy ${flag}`);
    if (FLAG_OPTIONS.has(flag) && attached === undefined) parsed[FLAG_OPTIONS.get(flag)] = true;
    else if (VALUE_OPTIONS.has(flag)) {
      const value = attached ?? args[++index];
      if (value === undefined) throw new GhUsageError(`flag needs an argument: ${flag}`);
      const slot = VALUE_OPTIONS.get(flag);
      if (slot === "rawField" || slot === "field") parsed.fields.push({ ...readFieldPair(value), typed: slot === "field" });
      else if (slot === "header") parsed.headers.push(value);
      else parsed[slot] = slot === "method" ? value.toUpperCase() : value;
    } else throw new GhUsageError(`unknown flag: ${flag}`);
  }
  if (parsed.endpoint === null) throw new GhUsageError("gh api: an endpoint is required");
  return parsed;
}
