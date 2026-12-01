import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { DEFAULT_GUARD, homeVariableLine, launchVariableLine, switchLine, untestedLine } from "../../core/context/session.mjs";
import { loadSinks } from "../../core/fs-atomic.mjs";
import { loadTopics } from "../../core/harness-scan/topics.mjs";
import { CATEGORIES } from "../../core/init/categories.mjs";
import { BEST_EFFORT_LINE, PLACEHOLDER, renderCodexRules } from "../../core/init/codex-rules.mjs";
import { QO, QO_TOPICS } from "../../core/harness-scan/question.mjs";
import { TOKEN_CLASS_LINES, TOKEN_CLOSING, TOKEN_OPENING, TOKEN_RECOMMEND, TOKEN_RECOMMEND_MERGE } from "../../core/init/token-line.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const TOPICS = `${SKILL}/assets/data/overlap-topics.json`;
const ASSET = `${SKILL}/assets/codex/calmer.rules`;
const APPROVED = "tests/fixtures/copy/approved.md";
const HOOK_SWITCHES = `${SKILL}/assets/guard/hook-switches.json`;
const SCRIPT = "/plugin/skills/calmer/scripts/calmer.mjs";

const read = (root, path) => readFileSync(join(root, path), "utf8");
const flat = (text) => String(text).replace(/\s+/g, " ");

function registryRows(root) {
  const folder = join(root, SKILL, "assets/registry");
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((name) => name.endsWith(".json")).flatMap((name) => {
    const value = JSON.parse(readFileSync(join(folder, name), "utf8"));
    return Array.isArray(value) ? value : [];
  });
}

function topicProblems(root) {
  if (!existsSync(join(root, TOPICS))) return [`${TOPICS} is missing`];
  let topics;
  try {
    topics = loadTopics(join(root, TOPICS));
  } catch (error) {
    return [error.message];
  }
  const rows = registryRows(root);
  const problems = [];
  for (const topic of topics.filter((entry) => entry.yields !== null)) {
    const row = rows.find((candidate) => candidate.id === topic.yields.key);
    if (row === undefined) continue;
    if (!isDeepStrictEqual(row.yield, topic.yields.yourRule)) problems.push(`the row ${row.id} yields ${JSON.stringify(row.yield)} but the topic ${topic.id} writes ${JSON.stringify(topic.yields.yourRule)} for "your rule decides"`);
  }
  for (const topic of topics.filter((entry) => entry.yields !== null)) {
    if (isDeepStrictEqual(topic.yields.yourRule, topic.yields.calmer)) problems.push(`the topic ${topic.id} writes the same value for "your rule decides" and "Calmer decides"`);
  }
  for (const topic of topics.filter((entry) => entry.yields !== null)) if (!(topic.id in QO_TOPICS)) problems.push(`the topic ${topic.id} has no question text`);
  const categories = CATEGORIES.map((category) => category.id);
  for (const topic of topics) if (!categories.includes(topic.category)) problems.push(`the topic ${topic.id} names the category ${topic.category}, which init does not have`);
  return problems;
}

function assetProblems(root) {
  if (!existsSync(join(root, ASSET))) return [`${ASSET} is missing`];
  const template = read(root, ASSET);
  if (template.split(PLACEHOLDER).length !== 2) return [`${ASSET} must hold the ${PLACEHOLDER} placeholder exactly once`];
  const problems = [];
  const bare = renderCodexRules({ global: undefined, scriptPath: SCRIPT, template });
  if (bare.rules.length !== 4 || bare.hasMergeRules) problems.push("a file rendered with no global answer must hold only the allowlist and contribution send rules");
  const sinks = loadSinks(join(root, SKILL, "assets/sinks"));
  const sink = sinks.kinds.get("codex-rules");
  if (sink === undefined || sink.mode !== "document" || sink.pattern !== ".codex/rules/calmer.rules") problems.push("the sink kind codex-rules must map .codex/rules/calmer.rules as a document");
  return problems;
}

function copyProblems(root) {
  if (!existsSync(join(root, APPROVED))) return [`${APPROVED} is missing`];
  const approved = flat(read(root, APPROVED));
  const texts = [
    TOKEN_OPENING, TOKEN_RECOMMEND, TOKEN_RECOMMEND_MERGE, TOKEN_CLOSING, ...Object.values(TOKEN_CLASS_LINES), BEST_EFFORT_LINE,
    switchLine("locks", "<time>"), switchLine("secrets", "<time>"), launchVariableLine("<NAME>"), homeVariableLine("<NAME>", "<folder>"), untestedLine("<client>", "<version>"),
    QO.question("<quote from file:line>", "<topic phrase>"), QO.why, QO.yours, QO.calmer,
    ...Object.values(QO_TOPICS).flatMap((copy) => [copy.phrase, copy.yours, copy.calmer]),
  ];
  return texts.filter((text) => !approved.includes(flat(text))).map((text) => `the text "${text.slice(0, 60)}" is not in the approved copy`);
}

function guardProblems(root) {
  if (!existsSync(join(root, HOOK_SWITCHES))) return [];
  const data = JSON.parse(read(root, HOOK_SWITCHES));
  const named = (data.hookManagers ?? []).map((entry) => entry.name);
  return named.filter((name) => !DEFAULT_GUARD.hookSwitches.includes(name)).map((name) => `the hook switch ${name} of ${HOOK_SWITCHES} is not named by the session banner`);
}

export const checks = [
  { name: "init overlap topics", run: topicProblems },
  { name: "init codex rules asset", run: assetProblems },
  { name: "init copy lines", run: copyProblems },
  { name: "init guard data", run: guardProblems },
];
