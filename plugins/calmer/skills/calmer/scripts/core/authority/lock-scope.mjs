import { gitPatterns } from "./patterns-git.mjs";

const NO = Object.freeze({ holds: false, evidence: "" });
const yes = (evidence) => ({ holds: true, evidence });
const plural = (count) => `${count} required ${count === 1 ? "check" : "checks"} succeeded`;
const verdicts = (reviews) => (Array.isArray(reviews) && reviews.length > 0 ? reviews.map((review) => `${review.login} ${review.state}`).join(", ") : "no reviews");

function commitScope(facts) {
  return facts?.leased === true && facts.branchIsDefault === false ? yes("on a branch of your leased work copy") : NO;
}

function pushScope(facts) {
  const { destination, leasedBranch, leased, rewritesRemote } = facts ?? {};
  if (destination?.resolved !== true || destination.isDefault !== false || destination.deletes !== false || rewritesRemote === true || destination.remoteIsOwn !== true) return NO;
  if (leased !== true || typeof leasedBranch !== "string" || !Array.isArray(destination.names) || destination.names.length === 0) return NO;
  return destination.names.every((name) => name === leasedBranch) ? yes("to the branch Calmer made for this task") : NO;
}

const sameName = (left, right) => typeof left === "string" && left === right;

function pullScope(facts) {
  const pull = facts?.pull;
  if (pull?.kind !== "pull-request" || typeof facts.leasedBranch !== "string") return NO;
  const own = pull.headBranch === facts.leasedBranch && pull.headBranch !== pull.defaultBranch;
  return own && sameName(pull.headRepo, pull.baseRepo) && sameName(pull.author, pull.viewer) ? yes("on the branch Calmer made for this task") : NO;
}

function passesCommand(facts, sha) {
  if (facts.bypass === true) return false;
  if (facts.form === "calmer-merge") return true;
  return facts.form === "gh-pr-merge" && typeof facts.matchHead === "string" && facts.matchHead === sha;
}

function mergeScope(facts) {
  const pull = facts?.pull;
  const rule = gitPatterns().scoped;
  if (pull?.kind !== "pull-request" || !rule.mergeAuthors.includes(pull.author) || !rule.mergeUpdates.includes(pull.update)) return NO;
  if (pull.waitMet !== true || !(pull.checksSucceeded >= rule.minRequiredChecks) || !passesCommand(facts, pull.headSha)) return NO;
  return yes(`head ${String(pull.headSha).slice(0, 7)}, ${plural(pull.checksSucceeded)}, reviews: ${verdicts(pull.reviews)}`);
}

function createScope(facts) {
  const { create, leasedBranch } = facts ?? {};
  const git = create?.git;
  if (typeof leasedBranch !== "string" || create?.foreign !== false || typeof git?.defaultBranch !== "string") return NO;
  const own = git.leased === true && git.branch === leasedBranch && leasedBranch !== git.defaultBranch;
  return own && (create.head === null || create.head === leasedBranch) ? yes("on the branch Calmer made for this task") : NO;
}

const SCOPES = Object.freeze({ commit: commitScope, push: pushScope, merge: mergeScope, "auto-merge": mergeScope, "pr-create": createScope });

export const scopeVerdict = (action, facts) => (SCOPES[action] ?? pullScope)(facts);
