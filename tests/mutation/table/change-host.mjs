const CLASSIFY = "plugins/calmer/skills/calmer/scripts/providers/github/guard/classify.mjs";
const OPERATIONS = "plugins/calmer/skills/calmer/scripts/providers/github/guard/operations.json";
const INTEGRITY = "tests/tools/release/integrity.mjs";

const OPERATIONS_TEST = "tests/change-host/operations.test.mjs";
const INTEGRITY_TEST = "tests/seams/integrity.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const ADMIN_OTHER = killer(OPERATIONS_TEST, "an administration name classified other fails the generator");
const RELEASE_RULES = killer(INTEGRITY_TEST, "C184: a ruleset that is not active, lists a bypass actor or can be bypassed by the caller is named");
const BARRIER_FORMS = killer(OPERATIONS_TEST, "the forms that remove the server barrier are always-deny and every other administration write is admin");

const OTHER_ADMIN_RULE = '  if (source.class === "other" && entry.admin) problems.push(`${at}: an administration name cannot be other`);\n';
const ADMIN_WORDS = 'const ADMIN_WORDS = ["ruleset", "protection", "environment", "deployment", "repository"];';
const EVERY_RULESET = "  for (const ruleset of [...mains, ...tags]) found.push(...bypassFindings(ruleset));\n";
const ENFORCEMENT_RULE = '  if (ruleset.enforcement !== "active") found.push(`${name}: enforcement is ${ruleset.enforcement}, not active`);\n';
const BYPASS_ACTORS_RULE = "  else if (ruleset.bypass_actors.length > 0) found.push(`${name}: ${ruleset.bypass_actors.length} bypass actor(s) listed, and none may be`);\n";
const CALLER_BYPASS_RULE = '  if (ruleset.current_user_can_bypass !== "never") found.push(`${name}: current_user_can_bypass is ${ruleset.current_user_can_bypass}, not never`);\n';

const alwaysDenyToAdmin = (key) => swap(OPERATIONS, `${key},"class":"always-deny"`, `${key},"class":"admin"`);
const GRAPHQL = (name) => `"name":"${name}"`;
const REST = (route) => `"route":"${route}"`;
const RULESET_ROUTE = "/repos/{owner}/{repo}/rulesets/{ruleset_id}";
const SWITCH_OFF_DENY = ',"deny":[{"field":"enforcement","in":["disabled","evaluate"]}]';

export const rows = [
  { id: "m40-the-generator-accepts-other-for-an-administration-name", mutant: "M40", defect: "the generator accepts the class other for a repository-administration name", killedBy: [ADMIN_OTHER], edits: [swap(CLASSIFY, OTHER_ADMIN_RULE, "")] },
  { id: "m40-the-administration-words-leave-out-repository", mutant: "M40", defect: "the generator no longer takes a name with Repository in it for an administration name, so other passes for it", killedBy: [ADMIN_OTHER], edits: [swap(CLASSIFY, ADMIN_WORDS, 'const ADMIN_WORDS = ["ruleset", "protection", "environment", "deployment"];')] },
  { id: "m40-the-release-step-only-checks-that-the-rulesets-exist", mutant: "M40", defect: "the release step only checks that a main ruleset and a tag ruleset exist and reads nothing else of them", killedBy: [RELEASE_RULES], edits: [swap(INTEGRITY, EVERY_RULESET, "")] },
  { id: "m40-the-release-step-accepts-a-ruleset-that-is-not-active", mutant: "M40", defect: "the release step accepts a ruleset whose enforcement is disabled or evaluate", killedBy: [RELEASE_RULES], edits: [swap(INTEGRITY, ENFORCEMENT_RULE, "")] },
  { id: "m40-the-release-step-accepts-a-listed-bypass-actor", mutant: "M40", defect: "the release step accepts a ruleset that lists a bypass actor", killedBy: [RELEASE_RULES], edits: [swap(INTEGRITY, BYPASS_ACTORS_RULE, "")] },
  { id: "m40-the-release-step-accepts-a-caller-that-can-bypass", mutant: "M40", defect: "the release step accepts a ruleset that the token of the caller can bypass", killedBy: [RELEASE_RULES], edits: [swap(INTEGRITY, CALLER_BYPASS_RULE, "")] },
  { id: "m51-approving-a-deployment-asks-and-does-not-deny", mutant: "M51", defect: "approving a deployment through GraphQL is an administration write that asks, and no longer an always-deny form", killedBy: [BARRIER_FORMS], edits: [alwaysDenyToAdmin(GRAPHQL("approveDeployments"))] },
  { id: "m51-approving-a-deployment-over-rest-asks-and-does-not-deny", mutant: "M51", defect: "approving a pending deployment over REST asks and no longer denies", killedBy: [BARRIER_FORMS], edits: [alwaysDenyToAdmin(REST("/repos/{owner}/{repo}/actions/runs/{run_id}/pending_deployments"))] },
  { id: "m51-deleting-a-ruleset-asks-and-does-not-deny", mutant: "M51", defect: "deleting a ruleset through GraphQL asks and no longer denies", killedBy: [BARRIER_FORMS], edits: [alwaysDenyToAdmin(GRAPHQL("deleteRepositoryRuleset"))] },
  { id: "m51-deleting-a-ruleset-over-rest-asks-and-does-not-deny", mutant: "M51", defect: "deleting a ruleset over REST asks and no longer denies", killedBy: [BARRIER_FORMS], edits: [alwaysDenyToAdmin(REST(RULESET_ROUTE))] },
  { id: "m51-deleting-a-branch-protection-asks-and-does-not-deny", mutant: "M51", defect: "deleting a branch protection rule asks and no longer denies", killedBy: [BARRIER_FORMS], edits: [alwaysDenyToAdmin(GRAPHQL("deleteBranchProtectionRule"))] },
  { id: "m51-switching-off-a-ruleset-asks-and-does-not-deny", mutant: "M51", defect: "updating a ruleset through GraphQL, which can switch it off, asks and no longer denies", killedBy: [BARRIER_FORMS], edits: [alwaysDenyToAdmin(GRAPHQL("updateRepositoryRuleset"))] },
  { id: "m51-switching-off-a-ruleset-over-rest-is-not-refused", mutant: "M51", defect: "the REST update of a ruleset no longer denies a body that sets enforcement to disabled or evaluate", killedBy: [BARRIER_FORMS], edits: [swap(OPERATIONS, `${REST(RULESET_ROUTE)},"class":"admin"${SWITCH_OFF_DENY}`, `${REST(RULESET_ROUTE)},"class":"admin"`)] },
];
