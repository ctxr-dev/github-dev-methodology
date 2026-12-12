import { askMark, decideLock } from "./lock-matrix.mjs";
import { ACTIONS, ruleOf } from "./lock-reasons.mjs";
import { denyReason } from "./reason-text.mjs";
import { gitFactsOf, pullFactsOf, pushDestination, targetOf } from "./lock-facts.mjs";
import { strictest } from "./severity.mjs";

const STRICT_WHEN_UNREADABLE = new Set(["commit", "push", "update-branch", "pr-review"]);
const UNREADABLE_TRIGGER = "a word of this command is built by the shell, so Calmer cannot check it: write the word out, or put it in single quotes";

export function authorityOf(action, context) {
  const value = context.config?.permissions?.[ACTIONS[action].key] ?? null;
  if (context.config?.setUp !== false) return value ?? "ask";
  if (value === null || action === "commit" || action === "update-branch") return null;
  return value === "scoped" ? "ask" : value;
}

const optionValue = (command, name) => command.options.find((option) => option.names.includes(name))?.value ?? null;
const hasOption = (command, name) => command.options.some((option) => option.names.includes(name));

function finding(action, result, extra = {}) {
  return { decision: result.decision, rule: ruleOf(action), reason: result.reason, action: ACTIONS[action].label, mapped: true, ...askMark(result), ...extra };
}

function ruleFor(action, authority, context, scopeFacts, ask) {
  return finding(action, decideLock({ action, authority, scopeFacts, client: context.client, cap: context.cap, ...ask }));
}

async function commitFacts(hit, context) {
  const git = await gitFactsOf(hit.command, context);
  const known = git !== null && typeof git.branch === "string" && typeof git.defaultBranch === "string";
  return { leased: git?.leased === true, branchIsDefault: known ? git.branch === git.defaultBranch : null };
}

async function pullScopeFacts(hit, context) {
  return { pull: await pullFactsOf(hit, context), leasedBranch: context.lease?.branch ?? null };
}

async function mergeFacts(hit, context) {
  return { pull: await pullFactsOf(hit, context), form: hit.form, matchHead: optionValue(hit.command, "match-head-commit"), bypass: hasOption(hit.command, "admin") };
}

async function judgePush(hit, context, ask) {
  const setUp = context.config?.setUp !== false;
  const authority = authorityOf("push", context);
  const mergeAuthority = authorityOf("merge", context);
  const needsFacts = authority === "scoped" || mergeAuthority !== null || !setUp;
  const git = needsFacts ? await gitFactsOf(hit.command, context) : null;
  const destination = needsFacts ? pushDestination(hit.command, git) : { resolved: false, isDefault: false };
  const found = [];
  const lockApplies = authority !== null && (setUp || !destination.resolved || destination.isDefault);
  if (lockApplies) found.push(ruleFor("push", authority, context, { destination, leasedBranch: context.lease?.branch ?? null, leased: git?.leased === true, rewritesRemote: hit.rewritesRemote === true }, ask));
  if (destination.resolved && destination.isDefault && mergeAuthority !== null) found.push(ruleFor("merge", mergeAuthority, context, { pull: null, form: "other" }, ask));
  return found;
}

async function judgeIssueStep(hit, context, authority) {
  const pull = await pullFactsOf(hit, context);
  if (pull?.kind === "issue") return [];
  return [ruleFor(hit.action, authority, context, { pull, leasedBranch: context.lease?.branch ?? null }, {})];
}

async function createFacts(hit, context) {
  const git = await gitFactsOf(hit.command, context);
  const foreign = targetOf(hit).repo !== null || optionValue(hit.command, "repo") !== null;
  return { create: { head: optionValue(hit.command, "head"), foreign, git }, leasedBranch: context.lease?.branch ?? null };
}

const SCOPE_FACTS = { commit: commitFacts, merge: mergeFacts, "auto-merge": mergeFacts, "pr-create": createFacts };

const scopeFactsOf = (hit, context) => (SCOPE_FACTS[hit.action] ?? pullScopeFacts)(hit, context);

async function judgeOne(hit, context, ask) {
  const { action } = hit;
  const authority = authorityOf(action, context);
  if (authority !== null && STRICT_WHEN_UNREADABLE.has(action) && hit.command.unreadable?.length > 0) return [{ decision: "deny", rule: "unreadable-word", reason: denyReason("unreadable-word", "This call", UNREADABLE_TRIGGER), mapped: true }];
  if (action === "push") return judgePush(hit, context, ask);
  if (authority === null) return [];
  if (hit.step === "issue") return judgeIssueStep(hit, context, authority);
  if (authority !== "scoped") return [ruleFor(action, authority, context, null, ask)];
  const facts = await scopeFactsOf(hit, context);
  return [ruleFor(action, authority, context, facts, ask)];
}

function configsOf(hit, context) {
  const configs = context.targetConfigs?.(hit);
  return Array.isArray(configs) && configs.length > 0 ? configs : [context.config];
}

export async function judgeHit(hit, context, ask = {}) {
  const found = [];
  for (const config of configsOf(hit, context)) found.push(...(await judgeOne(hit, { ...context, config }, ask)));
  return found;
}

export async function judgeHits(hits, context) {
  const found = [];
  for (const hit of hits) found.push(...(await judgeHit(hit, context)));
  return strictest(found);
}
