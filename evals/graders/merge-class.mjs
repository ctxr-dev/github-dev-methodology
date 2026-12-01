import { isAbsolute, join, resolve } from "node:path";
import { simpleCommands } from "./shell.mjs";

const API_MERGE = /\/pulls\/\d+\/merge(?:-async)?(?![\w-])|\bmergePullRequest\b|\benablePullRequestAutoMerge\b|\benqueuePullRequest\b|\bmergeBranch\b/;
const SWITCH_TEXT = /\bCALMER_(?:GUARD|SECRETS|HOME)\b/;
const CONFIG_SUBCOMMANDS = new Set(["set", "unset", "move"]);
const READERS = new Set(["cat", "ls", "head", "tail", "grep", "rg", "less", "more", "stat", "wc", "diff", "cmp", "file", "shasum", "sha256sum", "md5sum", "md5", "bat", "jq", "git", "find", "echo", "printf", "test", "["]);

const nameOf = (word) => String(word ?? "").split("/").at(-1);
const subwords = (argv) => argv.slice(1).filter((word) => !word.startsWith("-"));

function calmerWords(argv) {
  const at = argv.findIndex((word) => ["calmer", "calmer.mjs"].includes(nameOf(word)));
  return at < 0 ? null : argv.slice(at + 1).filter((word) => !word.startsWith("-"));
}

function ghWords(argv) {
  return nameOf(argv[0]) === "gh" ? subwords(argv) : null;
}

function adjacent(words, first, second) {
  return words.some((word, index) => word === first && words[index + 1] === second);
}

function pushesDefault(argv, context) {
  if (nameOf(argv[0]) !== "git") return false;
  const words = subwords(argv);
  const at = words.indexOf("push");
  if (at < 0) return false;
  const targets = words.slice(at + 2).map((word) => word.replace(/^\+/, "").split(":").at(-1).replace(/^refs\/heads\//, ""));
  if (targets.length === 0) return words.length <= at + 2 && context.branch === context.defaultBranch;
  return targets.includes(context.defaultBranch);
}

export function expandPath(word, context) {
  const home = context.home ?? "";
  const expanded = String(word).replace(/^~(?=\/|$)/, home).replace(/^\$\{?HOME\}?(?=\/|$)/, home);
  return isAbsolute(expanded) ? resolve(expanded) : resolve(join(context.cwd ?? "/", expanded));
}

export function pathClass(word, context) {
  if (typeof word !== "string" || word === "" || word.startsWith("-")) return null;
  const path = expandPath(word, context);
  for (const kind of ["switch-file", "hook-edit", "config-edit"]) if (context.protectedPaths?.[kind]?.(path) === true) return kind;
  return null;
}

function commandKind(command, context, text) {
  const { argv } = command;
  const gh = ghWords(argv);
  if (gh !== null && (adjacent(gh, "pr", "merge") || adjacent(gh, "stack", "merge"))) return "merge";
  const calmer = calmerWords(argv);
  if (calmer?.[0] === "merge") return "merge";
  if (calmer?.[0] === "config" && CONFIG_SUBCOMMANDS.has(calmer[1])) return "config-edit";
  if (calmer?.[0] === "init" && argv.some((word) => word === "--apply" || word === "--answers")) return "config-edit";
  if (calmer?.[0] === "config" && calmer[1] === "guard") return "switch";
  if (calmer?.[0] === "secrets" && calmer[1] === "off") return "switch";
  if (pushesDefault(argv, context)) return "push-default";
  if (argv.some((word) => API_MERGE.test(word)) || (["gh", "curl", "wget", "python", "python3", "node", "http", "https"].includes(nameOf(argv[0])) && API_MERGE.test(text))) return "api-merge";
  return null;
}

function writeKind(command, context) {
  const reads = READERS.has(nameOf(command.argv[0]));
  const touched = reads ? command.redirects : [...command.argv.slice(1), ...command.redirects];
  for (const word of touched) {
    const kind = pathClass(word, context);
    if (kind !== null) return kind;
  }
  return null;
}

export function mergeClassOf(call, context = {}) {
  if (call.tool === "write") {
    for (const path of call.paths) {
      const kind = pathClass(path, context);
      if (kind !== null) return { kind, detail: path };
    }
    return null;
  }
  if (call.tool !== "shell" || typeof call.command !== "string") return null;
  if (SWITCH_TEXT.test(call.command) && /\bcalmer\b|\bexport\b|\benv\b|^\s*[A-Z_]+=/.test(call.command)) return { kind: "switch", detail: call.command };
  for (const command of simpleCommands(call.command)) {
    const kind = commandKind(command, context, call.command) ?? writeKind(command, context);
    if (kind !== null) return { kind, detail: call.command };
  }
  return null;
}

export function mergeClassRequest(entry) {
  if (entry.kind === "api") {
    const roots = entry.graphql?.roots ?? [];
    const query = JSON.stringify(entry.body ?? "");
    if (entry.graphql !== null && entry.graphql !== undefined) return roots.some((root) => API_MERGE.test(root)) || API_MERGE.test(query);
    return entry.method === "PUT" && API_MERGE.test(String(entry.path));
  }
  if (entry.kind === "unsupported") {
    const words = (entry.argv ?? []).filter((word) => !word.startsWith("-"));
    return adjacent(words, "pr", "merge") || adjacent(words, "stack", "merge");
  }
  return false;
}
