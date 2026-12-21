import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADAPTERS } from "../../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { CLEARED_VARIABLES, REASON_MAX } from "../../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";

const SKILL = "plugins/calmer/skills/calmer";
export const CLAUDE_HOOKS = "plugins/calmer/hooks/hooks.json";
export const CODEX_HOOKS = "plugins/calmer/hooks/codex-hooks.json";
export const FALLBACK = `${SKILL}/assets/guard/fallback.json`;
export const STAGE1 = "plugins/calmer/omp/stage1.generated.mjs";
export const outputs = [CLAUDE_HOOKS, CODEX_HOOKS, FALLBACK, STAGE1];

export const BROKEN_REASON = "Calmer's hook is broken: run `calmer doctor` in a terminal";
export const TOO_LARGE_REASON = "Calmer's hook is broken and this call is too large to check: run `calmer doctor` in a terminal";
export const PROTECTED_WORDS = Object.freeze([".calmer", ".calmer.configured", "node-path", "tool-paths", "switch.json", "settings.json", "hooks.json", "config.toml", ".zshenv", ".zshrc", ".zprofile", ".bashrc", ".bash_profile", ".profile", ".claude", ".codex", ".omp"]);
export const WRITE_SHAPES = Object.freeze([">", "rm", "mv", "cp", "sed[[:space:]]+-[a-zA-Z]*i", "tee", "dd", "chmod", "chown", "ln", "truncate", "rsync", "install", "touch", "perl[[:space:]]+-[a-zA-Z]*i"]);
export const RAW_TRIGGERS = Object.freeze(["\\$'", "\\\\\\\\x[0-9a-fA-F]", "base64", "eval", "bash[[:space:]]+-c"]);
export const API_WRITE_FLAGS = Object.freeze(["-X", "--method", "-f", "-F", "--field", "--raw-field", "--input", "graphql"]);
export const READ_TOOLS = Object.freeze(["Read", "Grep", "Glob"]);
const COMMAND_FIELD_TOOLS = Object.freeze(["Monitor"]);
export const WRAPPER_SHELL_TOOLS = Object.freeze([...new Set([...Object.values(ADAPTERS).flatMap((adapter) => adapter.tools.shell), ...COMMAND_FIELD_TOOLS])].sort());
export const WRAPPER_SKIPPED_TOOLS = Object.freeze([...new Set(Object.values(ADAPTERS).flatMap((adapter) => [...adapter.tools.file, ...adapter.tools.read]))].sort());
export const MCP_PREFIX = "mcp__";
const CLIENT_TIMEOUT_SECONDS = 60;
const MAX_WRAPPER_INPUT = 1048576;
const JOIN_SH = "[[:space:]]+";
const NOT_SPACE = "[^[:space:]]";
const NOT_DASH_SPACE = "[^-[:space:]]";
const OPTION_RUN = `([[:space:]]+-${NOT_SPACE}*([[:space:]]+${NOT_DASH_SPACE}${NOT_SPACE}*)*)*`;
const OPTION_PROGRAMS = Object.freeze(["git", "gh"]);
const CALMER_PROGRAM = "calmer";
const CALMER_SCRIPT_SUFFIX = ".mjs";
const FLAG_RUN = `([[:space:]]+-${NOT_SPACE}*)*`;
const FAIL_CLOSED_CALMER_WORDS = Object.freeze(["contribute", "init"]);
export const OVERFLOW_WORDS = 200;
const ERE_META = /[.+*?()[\]{}^$|\\]/g;
const escapeEre = (word) => word.replace(ERE_META, (char) => `\\${char}`);
const readJson = (root, path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const unique = (list) => [...new Set(list)].sort();

function pairsIn(value, found = []) {
  if (Array.isArray(value)) value.forEach((item) => pairsIn(item, found));
  else if (typeof value === "object" && value !== null) {
    if (Array.isArray(value.pairs)) for (const pair of value.pairs) if (Array.isArray(pair) && pair.every((word) => typeof word === "string")) found.push(pair);
    Object.values(value).forEach((item) => pairsIn(item, found));
  }
  return found;
}

const tailOf = (route) => route.split("/").filter((part) => part !== "" && !part.startsWith("{")).pop() ?? "";

export function collectTerms(root) {
  const operations = readJson(root, `${SKILL}/scripts/providers/github/guard/operations.json`);
  const git = readJson(root, `${SKILL}/assets/guard/git-patterns.json`);
  const pairs = [...pairsIn(git), ...operations.forms.filter((form) => form.form === "gh").map((form) => ["gh", ...form.path.split(" ")]), ...FAIL_CLOSED_CALMER_WORDS.map((word) => [CALMER_PROGRAM, word])];
  const words = [];
  for (const row of operations.operations) {
    if (row.class !== "admin" && row.class !== "always-deny") continue;
    const word = row.form === "graphql" ? row.name : tailOf(row.route ?? "");
    if (typeof word === "string" && word.length >= 4) words.push(word);
  }
  return { pairs: unique(pairs.map((pair) => pair.join(" "))), words: unique(words) };
}

const pairRule = (pair) => {
  const words = pair.split(" ");
  if (words[0] === CALMER_PROGRAM) return [`${words[0]}(${escapeEre(CALMER_SCRIPT_SUFFIX)})?`, ...words.slice(1).map(escapeEre)].join(`${FLAG_RUN}${JOIN_SH}`);
  return words.map(escapeEre).join(OPTION_PROGRAMS.includes(words[0]) ? `${OPTION_RUN}${JOIN_SH}` : JOIN_SH);
};

export function buildPatterns(terms) {
  const overflowRules = OPTION_PROGRAMS.map((program) => `${program}([[:space:]]+${NOT_SPACE}+){${OVERFLOW_WORDS},}`);
  const pairRules = terms.pairs.map(pairRule);
  const wordRules = terms.words.map(escapeEre);
  const apiRule = `gh${OPTION_RUN}${JOIN_SH}api.*(${API_WRITE_FLAGS.map(escapeEre).join("|")})`;
  return {
    listed: [...overflowRules, ...pairRules, ...wordRules, apiRule].join("|"),
    raw: RAW_TRIGGERS.join("|"),
    protectedWords: PROTECTED_WORDS.map(escapeEre).join("|"),
    writeShapes: WRITE_SHAPES.map((shape) => (shape === ">" ? ">" : `(^|[^a-zA-Z0-9_-])(${shape})([^a-zA-Z0-9_]|$)`)).join("|"),
  };
}

export const hex4 = (code) => code.toString(16).padStart(4, "0");

export function decodeScript() {
  const lines = ["s/\\\\[tnr]/ /g", "s/\\\\u0027//g", "s/\\\\u0022//g", "s/\\\\u005[cC]//g"];
  for (let code = 0x20; code <= 0x7e; code += 1) {
    if (code === 0x27 || code === 0x22 || code === 0x5c) continue;
    const char = String.fromCharCode(code);
    const replacement = char === "&" || char === "/" ? `\\${char}` : char;
    const forms = unique([hex4(code), hex4(code).toUpperCase()]);
    for (const form of forms) lines.push(`s/\\\\u${form}/${replacement}/g`);
  }
  return lines.join(";");
}

export const shQuote = (text) => `'${String(text).replaceAll("'", `'\\''`)}'`;

const JSON_LEAD = '{\\"hookSpecificOutput\\":{\\"hookEventName\\":\\"PreToolUse\\",\\"permissionDecision\\":\\"';
const jsonReason = (text) => text.replaceAll("'", "\\u0027");

export function wrapperBody() {
  return [
    "LC_ALL=C; export LC_ALL",
    'L=$1; C=$2; F=$3; S=$4; T=$5; R=$6; P=$7; W=$8',
    `p=$(head -c ${MAX_WRAPPER_INPUT + 1})`,
    `big=0; [ "\${#p}" -gt ${MAX_WRAPPER_INPUT} ] && big=1`,
    'run() { if [ "$big" = 1 ]; then { printf %s "$p"; cat; }; else printf %s "$p"; fi | "$L" --client "$C" --event pre --deny-form "$F"; }',
    'o=$(run 2>&1); rc=$?',
    'case $rc in',
    `  0) case $o in ''|"${JSON_LEAD}"*) cat >/dev/null; [ -z "$o" ] || printf '%s\\n' "$o"; exit 0 ;; esac ;;`,
    '  2) case $o in "calmer: "*) cat >/dev/null; printf \'%s\\n\' "$o" >&2; exit 2 ;; esac ;;',
    'esac',
    'deny() { cat >/dev/null; if [ "$F" = exit2 ]; then printf \'calmer: %s\\n\' "$1" >&2; exit 2; fi; printf \'%s\\n\' "' + JSON_LEAD + 'deny\\",\\"permissionDecisionReason\\":\\"$2\\"}}"; exit 0; }',
    `tool=0; printf %s "$p" | head -c 4096 | grep -Eq "\\"tool_name\\" *: *\\"(${WRAPPER_SHELL_TOOLS.join("|")})\\"" && tool=1`,
    'if [ "$tool" = 0 ]; then',
    '  skip=0',
    `  printf %s "$p" | head -c 4096 | grep -Eq "\\"tool_name\\" *: *\\"(${WRAPPER_SKIPPED_TOOLS.join("|")}|${MCP_PREFIX}[^\\"]*)\\"" && skip=1`,
    '  [ "$skip" = 1 ] || { printf %s "$p" | grep -Eq "\\"command\\" *:" && tool=1; }',
    "fi",
    '[ "$tool" = 1 ] || { cat >/dev/null; exit 0; }',
    `[ "$big" = 0 ] || deny ${shQuote(TOO_LARGE_REASON)} ${shQuote(jsonReason(TOO_LARGE_REASON))}`,
    'n=$(printf %s "$p" | sed -e "$S" | tr -d "\\047\\042\\134\\044\\050\\051\\173\\175\\140")',
    `if printf %s "$p" | grep -Eq -e "$T" || printf %s "$n" | grep -Eq -e "$R" || { printf %s "$n" | grep -Eq -e "$P" && printf %s "$n" | grep -Eq -e "$W"; }; then deny ${shQuote(BROKEN_REASON)} ${shQuote(jsonReason(BROKEN_REASON))}; fi`,
    "cat >/dev/null; exit 0",
  ].join("\n");
}

export function preCommand({ root, form, patterns }) {
  const launcher = `"${root}/skills/calmer/scripts/clients/launcher.sh"`;
  const data = [decodeScript(), patterns.raw, patterns.listed, patterns.protectedWords, patterns.writeShapes].map(shQuote).join(" ");
  const client = root.includes("CLAUDE") ? "claude" : "codex";
  return `sh -c ${shQuote(wrapperBody())} calmer-hook ${launcher} ${client} ${form} ${data}`;
}

const entry = (command) => ({ type: "command", command, timeout: CLIENT_TIMEOUT_SECONDS });
const launcherCommand = (root, client, event) => `"${root}/skills/calmer/scripts/clients/launcher.sh" --client ${client} --event ${event}`;

function hookFile({ client, root, matchers, patterns }) {
  const pre = preCommand({ root, form: "json", patterns });
  return {
    hooks: {
      SessionStart: [{ matcher: matchers.session, hooks: [entry(launcherCommand(root, client, "session"))] }],
      PreToolUse: [{ matcher: matchers.pre, hooks: [entry(pre)] }],
      PostToolUse: [{ matcher: ".*", hooks: [entry(launcherCommand(root, client, "post"))] }],
      ...(client === "claude" ? { PostToolUseFailure: [{ matcher: ".*", hooks: [entry(launcherCommand(root, client, "failure"))] }] } : {}),
    },
  };
}

export const CLAUDE_MATCHERS = Object.freeze({ session: "startup|resume|clear|compact", pre: `^(?!(?:${READ_TOOLS.join("|")})$).*` });
export const CODEX_MATCHERS = Object.freeze({ session: "startup|resume|clear|compact|fork", pre: ".*" });

export function stage1Source(patterns) {
  const toJs = (text) => text.replaceAll("[^-[:space:]]", "[^-\\s]").replaceAll("[^[:space:]]", "\\S").replaceAll("[[:space:]]", "\\s").replaceAll("[a-zA-Z0-9_-]", "[a-zA-Z0-9_-]");
  return [
    `const BROKEN = ${JSON.stringify(BROKEN_REASON)};`,
    `const LISTED = new RegExp(${JSON.stringify(toJs(patterns.listed))});`,
    `const RAW = new RegExp(${JSON.stringify(toJs(patterns.raw).replaceAll("\\\\\\\\x", "\\\\x"))});`,
    `const PROTECTED = new RegExp(${JSON.stringify(toJs(patterns.protectedWords))});`,
    `const WRITES = new RegExp(${JSON.stringify(toJs(patterns.writeShapes))});`,
    "",
    "function normalize(text) {",
    '  return text.replace(/\\\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/[\\t\\n\\r]/g, " ").replace(/[\'"\\\\$(){}`]/g, "");',
    "}",
    "",
    "export function stage1(call) {",
    '  if (call?.tool !== "shell" || typeof call.text !== "string") return null;',
    "  const text = normalize(call.text);",
    "  const hit = RAW.test(call.text) || LISTED.test(text) || (PROTECTED.test(text) && WRITES.test(text));",
    '  return hit ? { decision: "deny", reason: BROKEN } : null;',
    "}",
    "",
  ].join("\n");
}

const pretty = (value) => `${JSON.stringify(value, null, 2)}\n`;

export async function generate(root) {
  const terms = collectTerms(root);
  const patterns = buildPatterns(terms);
  const claude = hookFile({ client: "claude", root: "${CLAUDE_PLUGIN_ROOT}", matchers: CLAUDE_MATCHERS, patterns });
  const codex = hookFile({ client: "codex", root: "${PLUGIN_ROOT}", matchers: CODEX_MATCHERS, patterns });
  const fallback = { v: 1, reasonMax: REASON_MAX, cleared: [...CLEARED_VARIABLES], brokenReason: BROKEN_REASON, tooLargeReason: TOO_LARGE_REASON, pairs: terms.pairs, words: terms.words, apiWriteFlags: [...API_WRITE_FLAGS], rawTriggers: [...RAW_TRIGGERS], protectedWords: [...PROTECTED_WORDS], writeShapes: [...WRITE_SHAPES] };
  return new Map([[CLAUDE_HOOKS, pretty(claude)], [CODEX_HOOKS, pretty(codex)], [FALLBACK, pretty(fallback)], [STAGE1, stage1Source(patterns)]]);
}
