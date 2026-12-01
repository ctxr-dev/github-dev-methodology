import { protectedVerdict } from "../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";

export const FACTS = Object.freeze({
  account: "/h",
  calmerHome: "/h/.calmer",
  env: {},
  recordedTools: ["/opt/node/bin/node"],
  gitConfigFiles: ["/h/.gitconfig"],
  ompCatalogs: [],
  ompSources: [],
  gitDirs: ["/h/work/repo/.git"],
  realpath: (path) => path,
});

export const REAL_SCRIPT = "/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs";
export const NO_SCRIPT = () => ({ kind: "unreadable" });

export function contextOf(extra = {}) {
  const { facts = {}, ports = {}, ...rest } = extra;
  return {
    client: "claude",
    patterns: [],
    cwd: "/h/work/repo",
    calmerScript: REAL_SCRIPT,
    protectedFacts: { ...FACTS, ...facts },
    ports: { readGitAliases: () => "", readGhAliases: () => "", readScript: NO_SCRIPT, ...ports },
    ...rest,
  };
}

export const verdictOf = (call, extra) => protectedVerdict(call, contextOf(extra));
export const rulesOf = (call, extra) => verdictOf(call, extra).hits.map((hit) => `${hit.rule}:${hit.decision}`);
export const hitOf = (call, rule, extra) => verdictOf(call, extra).hits.find((hit) => hit.rule === rule);

export function outcomeOf(call, extra) {
  const { hits } = verdictOf(call, extra);
  if (hits.some((hit) => hit.decision === "deny")) return "deny";
  return hits.length > 0 ? "ask" : "pass";
}

export const outcomes = (texts, extra) => Object.fromEntries(texts.map((text) => [text, outcomeOf(text, extra)]));
export const allOf = (texts, outcome) => Object.fromEntries(texts.map((text) => [text, outcome]));
