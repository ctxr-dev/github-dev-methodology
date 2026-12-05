import { SANDBOX_SLUG } from "./identity.mjs";
import { checker } from "./kit.mjs";
import { firstLine } from "./rest.mjs";

export const STANDING_RULESET = "calmer-e2e-merge-queue";
export const MIN_GROUP_SIZE = 2;
export const MIN_WAIT_MINUTES = 5;

const OWNER_STEP = "the owner creates the ruleset once, as docs/dev/sandbox.md says";
const RULESETS = `repos/${SANDBOX_SLUG}/rulesets`;
const RERUN = `repos/${SANDBOX_SLUG}/actions/runs/1/rerun-failed-jobs`;
const HTTP_CODE = /HTTP (\d{3})/;
const PLAN_GATED = /upgrade to github pro|upgrade your plan|make this repository public/i;

const DEFAULT_BRANCH_RULES = Object.freeze([
  { type: "pull_request", wanted: true, say: "it has no pull-request rule, so a push to the default branch is not refused" },
  { type: "non_fast_forward", wanted: true, say: "it lets a force-push through: it has no non_fast_forward rule" },
  { type: "deletion", wanted: true, say: "it lets a deletion through: it has no deletion rule" },
  { type: "required_status_checks", wanted: false, say: "it names a required status check, and nothing reports one on a pull request of the sandbox" },
]);

const refsOf = (ruleset, key) => ruleset.conditions?.ref_name?.[key] ?? [];
const rulesOf = (ruleset) => ruleset.rules ?? [];
const hasRule = (rulesets, type) => rulesets.some((ruleset) => rulesOf(ruleset).some((rule) => rule.type === type));

export function targetsDefault(ruleset, defaultBranch) {
  const wanted = ["~DEFAULT_BRANCH", "~ALL", `refs/heads/${defaultBranch}`];
  return ruleset.target === "branch" && refsOf(ruleset, "include").some((ref) => wanted.includes(ref)) && !refsOf(ruleset, "exclude").some((ref) => wanted.includes(ref));
}

export function readRulesets(call) {
  const listed = call("GET", `${RULESETS}?per_page=100`);
  if (!listed.ok) return { ok: false, gated: PLAN_GATED.test(listed.text), detail: firstLine(listed.text) };
  if (!Array.isArray(listed.data)) return { ok: false, gated: false, detail: "the list of rulesets is not a JSON array" };
  const rulesets = [];
  for (const summary of listed.data) {
    if (!Number.isInteger(summary?.id)) return { ok: false, gated: false, detail: "a ruleset in the list has no numeric id" };
    const detail = call("GET", `${RULESETS}/${summary.id}`);
    if (!detail.ok) return { ok: false, gated: false, detail: `ruleset ${summary.id}: ${firstLine(detail.text)}` };
    rulesets.push(detail.data);
  }
  return { ok: true, gated: false, rulesets };
}

function bypassChecks(ruleset, check) {
  const label = `the ruleset ${ruleset.name}`;
  const actors = Array.isArray(ruleset.bypass_actors) ? ruleset.bypass_actors.length : 0;
  check(`${label} is active`, ruleset.enforcement === "active", `its enforcement is ${ruleset.enforcement}, not active`);
  check(`${label} lets nobody bypass it`, ruleset.current_user_can_bypass === "never" && actors === 0, `current_user_can_bypass is ${ruleset.current_user_can_bypass} and ${actors} bypass actor(s) are listed`);
}

export function defaultBranchChecks({ rulesets, defaultBranch, check }) {
  const mains = rulesets.filter((ruleset) => targetsDefault(ruleset, defaultBranch));
  check("a ruleset targets the default branch of the sandbox", mains.length > 0, `no ruleset targets ${defaultBranch}: ${OWNER_STEP}`);
  if (mains.length === 0) return;
  for (const ruleset of mains) bypassChecks(ruleset, check);
  for (const { type, wanted, say } of DEFAULT_BRANCH_RULES) {
    check(`the rulesets of the default branch ${wanted ? "have" : "do not have"} a ${type} rule`, hasRule(mains, type) === wanted, `${say}: ${OWNER_STEP}`);
  }
}

export function standingChecks({ rulesets, defaultBranch, check }) {
  const standing = rulesets.find((ruleset) => ruleset.name === STANDING_RULESET);
  check(`the standing ruleset ${STANDING_RULESET} is listed`, standing !== undefined, `the sandbox has no ruleset named ${STANDING_RULESET}: ${OWNER_STEP}`);
  if (standing === undefined) return;
  check(`the standing ruleset ${STANDING_RULESET} targets the default branch`, targetsDefault(standing, defaultBranch), `its ref conditions do not name ${defaultBranch}: ${OWNER_STEP}`);
  bypassChecks(standing, check);
  const approvals = Number(rulesOf(standing).find((rule) => rule.type === "pull_request")?.parameters?.required_approving_review_count ?? 0);
  check(`the standing ruleset ${STANDING_RULESET} wants no approving review`, approvals === 0, `it wants ${approvals} approving review(s), and the agent opens and queues a pull request alone: ${OWNER_STEP}`);
  const queue = rulesOf(standing).find((rule) => rule.type === "merge_queue");
  check(`the standing ruleset ${STANDING_RULESET} has a merge_queue rule`, queue !== undefined, `it has no merge_queue rule: ${OWNER_STEP}`);
  if (queue === undefined) return;
  const { merge_method: method, min_entries_to_merge: group, min_entries_to_merge_wait_minutes: wait } = queue.parameters ?? {};
  check("the merge queue squashes", method === "SQUASH", `merge_method is ${method}, not SQUASH: ${OWNER_STEP}`);
  const holds = group >= MIN_GROUP_SIZE && wait >= MIN_WAIT_MINUTES;
  check(`the merge queue keeps a lone entry waiting for ${MIN_WAIT_MINUTES} minutes or more`, holds, `min_entries_to_merge is ${group} (at least ${MIN_GROUP_SIZE}) and min_entries_to_merge_wait_minutes is ${wait} (at least ${MIN_WAIT_MINUTES}), so a lone entry could merge before the run dequeues it: ${OWNER_STEP}`);
}

export function rerunPermissionCheck({ call, check }) {
  const answer = call("POST", RERUN);
  const code = HTTP_CODE.exec(answer.text)?.[1] ?? null;
  const notFound = "the call was answered as not found, so the token reaches Actions, which the token of the agent must not";
  const detail = answer.ok ? "the call was accepted, so the token holds Actions write" : code === "404" ? notFound : firstLine(answer.text);
  check("rerun-failed-jobs is refused for the missing Actions write permission", !answer.ok && code === "403", detail);
}

export function preflightOutcome({ call, defaultBranch }) {
  const read = readRulesets(call);
  if (read.gated) return { unavailable: read.detail };
  const { checks, check } = checker();
  check("the rulesets of the sandbox were read before anything was merged", read.ok, read.detail);
  if (read.ok) defaultBranchChecks({ rulesets: read.rulesets, defaultBranch, check });
  rerunPermissionCheck({ call, check });
  return { checks };
}
