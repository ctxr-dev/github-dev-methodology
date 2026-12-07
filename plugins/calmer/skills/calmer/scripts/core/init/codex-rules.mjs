import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SEND_KIND } from "../contribute/record.mjs";

export const RULES_FILE = "calmer.rules";
export const PLACEHOLDER = "{{rules}}";
export const TEMPLATE_PATH = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/codex/calmer.rules");
export const PR_STEPS = Object.freeze(["create", "ready", "comment", "review", "edit", "close"]);
export const APPLY_EVERYWHERE_LINE = "Codex rules apply in every project on this machine";
export const MERGE_RULES_LINE = "Codex rules block raw `gh pr merge` in all repos; a `scoped` in-scope merge on Codex goes through `calmer merge`, which asks first";
export const BEST_EFFORT_LINE = "Codex lets a command through when Calmer's guard fails. Until doctor confirms that the guard works in Codex, treat \"Balanced\" and \"Solo autopilot\" there, and the always-blocked actions, as best effort. Rules for \"Never\" and for merging are also in Codex's own rules file.";
export const PATH_UNKNOWN_LINE = "The Codex rules file does not name the plugin that is running. Run calmer init in your terminal to write the file again.";
export const pathDiffersLine = (written, running) => `The Codex rules file names ${written}, which is not the plugin that is running (${running}). Run calmer init in your terminal to write the file again.`;

const MERGE_KEYS = Object.freeze(["permissions.merge", "permissions.auto_merge"]);
const TERMINAL_ONLY = "Type this command in your own terminal, outside Codex.";
const MERGE_WHY = "Merging goes through calmer merge, which asks first.";
const rule = (id, decision, pattern, why, example) => ({ id, decision, pattern, why, example });

function allowlistRules(script) {
  return [
    rule("secrets-allow", "forbidden", ["calmer", "secrets", "allow"], TERMINAL_ONLY, ["calmer", "secrets", "allow", "7f3a"]),
    rule("secrets-allow-long", "forbidden", ["node", script, "secrets", "allow"], TERMINAL_ONLY, ["node", script, "secrets", "allow", "7f3a"]),
  ];
}

function contributeRules(script) {
  return [
    rule(SEND_KIND, "forbidden", ["calmer", "contribute", "send", "--apply"], TERMINAL_ONLY, ["calmer", "contribute", "send", "--apply", "7f3a"]),
    rule(`${SEND_KIND}-long`, "forbidden", ["node", script, "contribute", "send", "--apply"], TERMINAL_ONLY, ["node", script, "contribute", "send", "--apply", "7f3a"]),
  ];
}

function mergeRules(script) {
  return [
    rule("merge-gh", "forbidden", ["gh", "pr", "merge"], MERGE_WHY, ["gh", "pr", "merge", "5"]),
    rule("merge-stack", "forbidden", ["gh", "stack", "merge"], MERGE_WHY, ["gh", "stack", "merge"]),
    rule("merge-calmer", "prompt", ["calmer", "merge"], "calmer merge asks before it merges.", ["calmer", "merge", "5"]),
    rule("merge-calmer-long", "prompt", ["node", script, "merge"], "calmer merge asks before it merges.", ["node", script, "merge", "5"]),
  ];
}

function neverRules(set) {
  const rules = [];
  if (set["permissions.commit"] === "never") rules.push(rule("commit-never", "forbidden", ["git", "commit"], "You answered Never for commits at your defaults.", ["git", "commit", "wip"]));
  if (set["permissions.push"] === "never") rules.push(rule("push-never", "forbidden", ["git", "push"], "You answered Never for pushes at your defaults.", ["git", "push", "origin"]));
  if (set["permissions.pr"] === "never") {
    const why = "You answered Never for pull request steps at your defaults.";
    for (const step of PR_STEPS) rules.push(rule(`pr-${step}-never`, "forbidden", ["gh", "pr", step], why, ["gh", "pr", step, "5"]));
    rules.push(rule("pr-rerun-never", "forbidden", ["gh", "run", "rerun"], why, ["gh", "run", "rerun", "9"]));
  }
  return rules;
}

const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/;

function quote(text) {
  if (CONTROL.test(text)) throw new RangeError("calmer: a Codex rule cannot hold a control character");
  return JSON.stringify(text);
}

const list = (tokens) => `[${tokens.map((token) => (Array.isArray(token) ? list(token) : quote(token))).join(", ")}]`;

const renderRule = (entry) => [
  "prefix_rule(",
  `    pattern = ${list(entry.pattern)},`,
  `    decision = ${quote(entry.decision)},`,
  `    justification = ${quote(entry.why)},`,
  `    match = [${list(entry.example)}],`,
  ")",
].join("\n");

export function renderCodexRules({ global, scriptPath, versionlessPath = null, template = readFileSync(TEMPLATE_PATH, "utf8") }) {
  const script = versionlessPath ?? scriptPath;
  if (typeof script !== "string" || !isAbsolute(script)) throw new RangeError("calmer: the Codex rules need the absolute path of the plugin's calmer.mjs");
  const set = global ?? {};
  const hasMerge = MERGE_KEYS.some((key) => set[key] !== undefined && set[key] !== null);
  const rules = [...allowlistRules(script), ...contributeRules(script), ...(hasMerge ? mergeRules(script) : []), ...neverRules(set)];
  const body = rules.map(renderRule).join("\n\n");
  return { text: template.replace(PLACEHOLDER, () => body), rules, hasMergeRules: hasMerge };
}

export function codexHome({ account, env = {} }) {
  return typeof env.CODEX_HOME === "string" && isAbsolute(env.CODEX_HOME) ? env.CODEX_HOME : join(account, ".codex");
}

export const rulesPath = (options) => join(codexHome(options), "rules", RULES_FILE);

function readIfPresent(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

export function planCodexRules({ account, env = {}, global, scriptPath, versionlessPath = null, template }) {
  const home = codexHome({ account, env });
  const path = join(home, "rules", RULES_FILE);
  const rendered = renderCodexRules({ global, scriptPath, versionlessPath, template });
  const current = readIfPresent(path);
  const action = current === null ? "create" : current === rendered.text ? "unchanged" : "update";
  return { path, folderExists: existsSync(home), action, text: rendered.text, current, hasMergeRules: rendered.hasMergeRules, rules: rendered.rules.map(({ id, decision }) => ({ id, decision })) };
}

export async function writeCodexRules({ plan, atomic, confirmed }) {
  if (!plan.folderExists) return { status: "no-codex-folder", path: plan.path };
  if (confirmed !== true) return { status: "not-confirmed", path: plan.path };
  if (plan.action === "unchanged") return { status: "unchanged", path: plan.path };
  await atomic.writeKind("codex-rules", plan.path, plan.text);
  return { status: plan.action === "create" ? "created" : "updated", path: plan.path };
}

export async function refreshCodexRules(options) {
  const plan = planCodexRules(options);
  if (plan.current === null) return { status: "absent", path: plan.path };
  return writeCodexRules({ plan, atomic: options.atomic, confirmed: true });
}

const LONG_FORM = /"node",\s*("(?:[^"\\]|\\.)*")/;

export function rulesPathOf(text) {
  const found = LONG_FORM.exec(String(text));
  if (found === null) return null;
  try {
    return JSON.parse(found[1]);
  } catch {
    return null;
  }
}

export function checkRulesPath({ text, scriptPath, versionlessPath = null }) {
  const written = rulesPathOf(text);
  const running = versionlessPath ?? scriptPath;
  if (written === null) return { state: "unknown", written, running };
  const same = resolve(written) === resolve(scriptPath) || (versionlessPath !== null && resolve(written) === resolve(versionlessPath));
  return { state: same ? "match" : "differs", written, running };
}

export const hasMergeRules = (text) => /"gh",\s*"pr",\s*"merge"/.test(String(text));

export function codexRulesLines({ present, text = "", scriptPath, versionlessPath = null, canaryGreen = false }) {
  const lines = [];
  if (present) {
    lines.push({ id: "codex-rules", level: "ok", message: APPLY_EVERYWHERE_LINE });
    if (hasMergeRules(text)) lines.push({ id: "codex-rules.merge", level: "ok", message: MERGE_RULES_LINE });
    const path = checkRulesPath({ text, scriptPath, versionlessPath });
    if (path.state === "differs") lines.push({ id: "codex-rules.path", level: "fail", message: pathDiffersLine(path.written, path.running) });
    if (path.state === "unknown") lines.push({ id: "codex-rules.path", level: "warn", message: PATH_UNKNOWN_LINE });
    if (path.state === "match") lines.push({ id: "codex-rules.path", level: "ok", message: "the Codex rules name the plugin that is running" });
  }
  if (!canaryGreen) lines.push({ id: "codex-rules.best-effort", level: "warn", message: BEST_EFFORT_LINE });
  return lines;
}
