import { basename } from "node:path";

export const isAllowedHookEnv = (name, data) => data.allow.some((rule) => (rule.match === "prefix" ? name.startsWith(rule.name) : name === rule.name));

export function exportVerdict(name, switches) {
  if (switches.calmerWords.includes(name)) return "deny";
  return switches.hookManagers.find((entry) => entry.name === name)?.verdict ?? "pass";
}

export function hookEnvVerdict(name, envAllow, switches) {
  const exported = exportVerdict(name, switches);
  if (exported === "deny") return "deny";
  return isAllowedHookEnv(name, envAllow) ? "pass" : "ask";
}

export const mcpTierOf = (toolName, data) => (data.tokens.some((token) => toolName.toLowerCase().includes(token)) ? "write" : "read");
export const mcpTiers = (toolName, data) => data.tiers[mcpTierOf(toolName, data)];

export const nestedClientOf = (program, switches) => Object.keys(switches.clients).find((client) => switches.clients[client].binaries.includes(basename(program))) ?? null;

const SHORT_FLAG = /^-[A-Za-z]$/;

function flagValue(words, index, flag) {
  const word = words[index];
  if (word === flag) return { found: true, value: words[index + 1] ?? null };
  if (word.startsWith(flag + "=")) return { found: true, value: word.slice(flag.length + 1) };
  if (SHORT_FLAG.test(flag) && word.startsWith(flag)) return { found: true, value: word.slice(flag.length) };
  return { found: false, value: null };
}

const valueFits = (spec, value) => {
  if (spec.values !== undefined) return value !== null && spec.values.includes(value);
  if (spec.valuePattern !== undefined) return value !== null && new RegExp(spec.valuePattern).test(value);
  return true;
};

export function nestedFlagHits(words, switches) {
  const client = nestedClientOf(words[0] ?? "", switches);
  if (client === null) return { client: null, hits: [] };
  const hits = [];
  for (let index = 1; index < words.length; index += 1) {
    for (const spec of switches.clients[client].flags) {
      const { found, value } = flagValue(words, index, spec.flag);
      if (found && valueFits(spec, value)) hits.push({ flag: spec.flag, effect: spec.effect, value });
    }
  }
  return { client, hits };
}

export function nestedEnvHits(names, client, switches) {
  const own = switches.clients[client]?.env ?? [];
  const calmer = names.filter((name) => switches.calmerWords.includes(name)).map((name) => ({ name, effect: "calmer-word" }));
  return [...own.filter((spec) => names.includes(spec.name)).map((spec) => ({ name: spec.name, effect: spec.effect })), ...calmer];
}
