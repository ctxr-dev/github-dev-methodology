import { decideLock } from "./lock-matrix.mjs";
import { ACTIONS, ruleOf } from "./lock-reasons.mjs";
import { gitFactsOf, pullFactsOf, pushDestination } from "./lock-facts.mjs";
import { strictest } from "./severity.mjs";

const STRICT_WHEN_UNREADABLE = new Set(["commit", "push", "update-branch", "pr-review"]);
const UNREADABLE_REASON = "A word of this call is built by the shell, so Calmer cannot read it. Write the command out in plain words. If you really want it, run the same command yourself in a terminal.";

export function authorityOf(action, context) {
  const value = context.config?.permissions?.[ACTIONS[action].key];
  if (value === undefined || value === null) return null;
  if (context.config.setUp !== false) return value;
  if (action === "commit" || action === "update-branch") return null;
  return value === "scoped" ? "ask" : value;
}

const optionValue = (command, name) => command.options.find((option) => option.names.includes(name))?.value ?? null;

function finding(action, result, extra = {}) {
  return { decision: result.decision, rule: ruleOf(action), reason: result.reason, action: ACTIONS[action].label, mapped: true, ...extra };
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
  return { pull: await pullFactsOf(hit, context), form: hit.form, matchHead: optionValue(hit.command, "match-head-commit") };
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
  if (lockApplies) found.push(ruleFor("push", authority, context, { destination }, ask));
  if (destination.resolved && destination.isDefault && mergeAuthority !== null) found.push(ruleFor("merge", mergeAuthority, context, { pull: null, form: "other" }, ask));
  return found;
}

async function judgeIssueStep(hit, context, authority) {
  const pull = await pullFactsOf(hit, context);
  if (pull?.kind === "issue") return [];
  return [ruleFor(hit.action, authority, context, { pull, leasedBranch: context.lease?.branch ?? null }, {})];
}

export async function judgeHit(hit, context, ask = {}) {
  const { action } = hit;
  const authority = authorityOf(action, context);
  if (authority !== null && STRICT_WHEN_UNREADABLE.has(action) && hit.command.unreadable?.length > 0) return [{ decision: "deny", rule: "unreadable-word", reason: `unreadable-word: ${UNREADABLE_REASON}`, mapped: true }];
  if (action === "push") return judgePush(hit, context, ask);
  if (authority === null) return [];
  if (hit.step === "issue") return judgeIssueStep(hit, context, authority);
  if (authority !== "scoped") return [ruleFor(action, authority, context, null, ask)];
  const facts = action === "commit" ? await commitFacts(hit, context) : action === "merge" || action === "auto-merge" ? await mergeFacts(hit, context) : await pullScopeFacts(hit, context);
  return [ruleFor(action, authority, context, facts, ask)];
}

export async function judgeHits(hits, context) {
  const found = [];
  for (const hit of hits) found.push(...(await judgeHit(hit, context)));
  return strictest(found);
}
