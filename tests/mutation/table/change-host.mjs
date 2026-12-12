const CLASSIFY = "plugins/calmer/skills/calmer/scripts/providers/github/guard/classify.mjs";
const OPERATIONS = "plugins/calmer/skills/calmer/scripts/providers/github/guard/operations.json";
const INTEGRITY = "tests/tools/release/integrity.mjs";
const STACKS_HANDLER = "tests/helpers/fake-gh/handlers/stacks.mjs";
const STACK_READ = { file: "tests/change-host/fake-queue-and-stacks.test.mjs", test: "the stack read answers the entries in stack order with the position of the asked pull request" };

const OPERATIONS_TEST = "tests/change-host/operations.test.mjs";
const INTEGRITY_TEST = "tests/seams/integrity.test.mjs";
const REDUCER = "plugins/calmer/skills/calmer/scripts/providers/github/guard/dump.mjs";
const SEND_TEXT_TEST = "tests/change-host/send-text.test.mjs";
const CLOSING_SENDS = { file: "tests/change-host/send-text-closing.test.mjs", test: "the six gh rows that close, reopen or merge are send rows, so their comment, subject and body are scanned" };
const SEND_TEXT_HOOK_TEST = "tests/change-host/send-text-hook.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const MERGE_COMMAND = "plugins/calmer/skills/calmer/scripts/commands/merge.mjs";
const OUTCOME_GATE = "plugins/calmer/skills/calmer/scripts/core/merge/outcome-gate.mjs";
const MERGE_VERDICT_TEST = "tests/change-host/merge-verdict.test.mjs";
const MERGE_REFUSED = killer(MERGE_VERDICT_TEST, "a configured reviewer's changes_requested, with GitHub's decision none, refuses the merge under ask and scoped and names the outcome");
const MERGE_GATE_NAMED = killer(MERGE_VERDICT_TEST, "an open top-severity thread of a gate reviewer refuses the merge and the evidence lines name the gate");
const MERGE_BAD_MAP = killer(MERGE_VERDICT_TEST, "a reviewer map that fails validation refuses the merge with exit 1 before anything is judged");
const PUSH_SCOPE_FACTS = "plugins/calmer/skills/calmer/scripts/providers/github/guard/scope-facts.mjs";
const PUSH_TESTS = "tests/change-host/scope-facts.test.mjs";
const PUSH_FIRST_READ = killer(PUSH_TESTS, "a pull request reads as the facts the merge scope needs, in one call");
const PUSH_BOUNDARY = killer(PUSH_TESTS, "the wait is 14 days from the last push GitHub recorded for this head: the boundary counts, a day less does not, a later force push of it resets it");
const PUSH_FORGED_DATE = killer(PUSH_TESTS, "the wait never counts from a date a committer sets: an old commit date, push date or author date proves nothing");
const PUSH_STRANGERS = killer(PUSH_TESTS, "a check suite no push of this head started, a force push of another commit and an unreadable time are no record of a push of this head");
const PUSH_LATEST = killer(PUSH_TESTS, "the latest push record of this head sets the wait, so a push-started suite after an older one restarts it");

const ADMIN_OTHER = killer(OPERATIONS_TEST, "an administration name classified other fails the generator");
const RELEASE_RULES = killer(INTEGRITY_TEST, "C184: a ruleset that is not active, lists a bypass actor or can be bypassed by the caller is named");
const BARRIER_FORMS = killer(OPERATIONS_TEST, "the forms that remove the server barrier are always-deny and every other administration write is admin");

const DOCTOR_CHECK = "plugins/calmer/skills/calmer/scripts/core/doctor-checks/change-host.mjs";
const DOCTOR_TEST = "tests/change-host/doctor.test.mjs";
const SCOPED_NO_CHECK = killer(DOCTOR_TEST, "a scoped merge or auto-merge with no required check is an error that names the key and the branch");
const SCOPED_BOTH = killer(DOCTOR_TEST, "both keys scoped with no required check are both named in the one error");
const SCOPED_NEGATIVES = killer(DOCTOR_TEST, "a scoped key with one required check, or no check with ask or never, stays ok");

const OWN_PULLS = "plugins/calmer/skills/calmer/scripts/providers/github/merge-queue.mjs";
const OWN_PULLS_TEST = "tests/change-host/own-pulls.test.mjs";
const OWN_PULLS_LISTS = killer(OWN_PULLS_TEST, "it lists the open pull requests the viewer opened as branch, number and title, in the order read");
const OWN_PULLS_FORKS = killer(OWN_PULLS_TEST, "a pull request from a fork and a pull request with no author are not listed");
const OWN_PULLS_PAGES = killer(OWN_PULLS_TEST, "it follows the cursor until the last page and keeps the order across pages");
const OWN_PULLS_CAP = killer(OWN_PULLS_TEST, "it refuses to answer from a partial read when there are more pages than it will follow");
const FORK_PULL_OF_VIEWER = killer("tests/change-host/pull-for.test.mjs", "L3: a pull request from a fork is the answer when the viewer wrote it, so a contribution shows its pull request, and it is not when someone else wrote it");
const FORK_FILTER = "node.isCrossRepository !== true || (typeof viewer === \"string\" && node.author?.login === viewer)";
const QUEUE_HANDLER = "tests/helpers/fake-gh/handlers/merge-queue-entry.mjs";
const FORK_FLOW_PULLS = killer("tests/change-host/fake-queue-and-stacks.test.mjs", "L3: with no queue seeded for the repository the lookup by branch answers from the pull requests the fork flow created, whatever their state");
const REVIEW_HISTORY = "plugins/calmer/skills/calmer/scripts/providers/github/governance.mjs";
const REVIEW_HISTORY_TEST = "tests/change-host/governance-reviewers.test.mjs";
const REVIEWED_ONCE_PER_PULL = killer(REVIEW_HISTORY_TEST, "recentReviewers counts the pull requests each person reviewed, once per pull request");
const REVIEWED_BY_PEOPLE_ONLY = killer(REVIEW_HISTORY_TEST, "recentReviewers leaves out bots, the author of the pull request and reviews without an author");
const NESTED_GRAPHQL = killer(SEND_TEXT_TEST, "a text field nested in an input object or a list is found in a GraphQL mutation, after the top-level names, and a loop ends");
const NESTED_REST = killer(SEND_TEXT_TEST, "a text field nested in a REST body, behind a $ref, in a free-form object or in a raw body is found, and typed fields are not");
const EVERY_TEXT_SENDS = killer(SEND_TEXT_TEST, "every operation with a free-text field is a send, unless its row gives a justified reason that it sends no user text");
const GRAPHQL_TEXT_DENIED = killer(SEND_TEXT_HOOK_TEST, "a seeded token in the text of a GraphQL mutation that posts text is denied by the outbound scan");
const GIST_RELEASE_DENIED = killer("tests/change-host/send-class-hook.test.mjs", "a seeded token in a gist or a release send is denied by the outbound scan, ahead of the release ask");
const gistRow = (verb) => `{"id":"gh-gist-${verb}","form":"gh","path":"gist ${verb}","class":"other","reason":"a gist is a paste of text that no work item owns","send":true}`;
const releaseRow = (verb) => `{"id":"gh-release-${verb}","form":"gh","path":"release ${verb}","class":"other","reason":"a release publishes notes and files under a tag that the release lock asks about","send":true}`;
const noSend = (row) => row.replace(',"send":true', "");

const GRAPHQL_DESCENT = "    if (inputs.has(type)) found.push(...graphqlText({ typeName: type, inputs, path: here, trail: [...trail, typeName] }));\n";
const FREE_FORM_NAME = "(TEXT_FIELDS.includes(name) || isFreeForm(spec, child, seen))";
const CHECK_RUN_ROW = '{"id":"gql-createCheckRun","form":"graphql","name":"createCheckRun","class":"other","reason":"a write outside pull requests, issues, branches and repository administration","test":{},"send":true}';
const SIZE_VERDICT = "plugins/calmer/skills/calmer/scripts/core/size/verdict.mjs";
const SIZE_EXIT_NAMES = killer("tests/change-host/size-exit-codes.test.mjs", "the size step names its exit codes through EXIT and writes no bare number");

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

const GUARD_INDEX = "plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
const GUARD_EXPORTS = killer("tests/change-host/guard-exports.test.mjs", "CHA-10: every export of the guard table module is imported by a script");
const GUARD_PATTERNS_EXPORT = "export const guardPatterns = () => (combined ??= Object.freeze([...load().forms, ...load().operations]));";
const GUARD_STEPS_SOURCE = killer("tests/change-host/guard-steps.test.mjs", "CHA-11: the guard generator takes the pull request steps from the lock reasons and keeps no list of its own");
const GUARD_STEPS_ACCEPTED = killer("tests/change-host/guard-steps.test.mjs", "CHA-11: the generator accepts every pull request step of the lock reasons and names them all when it refuses another");
const STEP_DERIVATION = 'const PR_ROW_STEPS = Object.freeze(PR_STEPS.map((action) => action.replace(/^pr-/, "")));';
const STEP_LITERAL = 'const PR_ROW_STEPS = Object.freeze(["create", "ready", "comment", "review", "edit", "close", "reopen", "lock", "rerun", "reviewers", "round", "update-branch"]);';

const GITHUB_SNAPSHOT = "plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
const CONTRACT_SNAPSHOT = killer("tests/change-host/change-host.test.mjs", "the snapshot of the GitHub adapter says the neutral word for every mapped value of the host");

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
  { id: "m285-the-generator-does-not-read-nested-input-text", mutant: "M285", defect: "the GraphQL reduction stops at the top level of an input, so a check run summary or an annotation message is not listed as text and its mutation is not a send", killedBy: [NESTED_GRAPHQL], edits: [swap(REDUCER, GRAPHQL_DESCENT, "")] },
  { id: "m286-the-generator-lists-only-fields-named-like-text", mutant: "M286", defect: "the REST reduction lists a field only by its name, so a dispatch client_payload, a workflow input map or a snapshot metadata object is not listed as text", killedBy: [NESTED_REST], edits: [swap(REDUCER, FREE_FORM_NAME, "TEXT_FIELDS.includes(name)")] },
  { id: "m287-a-check-run-mutation-is-not-a-send", mutant: "M287", defect: "the row for createCheckRun carries no send, so a token in its output summary reaches the generic ask and is not denied", killedBy: [EVERY_TEXT_SENDS, GRAPHQL_TEXT_DENIED], edits: [swap(OPERATIONS, CHECK_RUN_ROW, CHECK_RUN_ROW.replace(',"send":true', ""))] },
  { id: "m993-the-size-step-writes-its-block-exit-as-a-bare-number", mutant: "M993", defect: "the size verdict writes the not ready exit as the bare number 3, so the size step names an exit code in a way the exit table does not see", killedBy: [SIZE_EXIT_NAMES], edits: [swap(SIZE_VERDICT, 'mode === "block" && loud ? EXIT.notReady : EXIT.ok', 'mode === "block" && loud ? 3 : EXIT.ok')] },
  { id: "m301-a-gist-write-is-not-a-send", mutant: "M301", defect: "the rows of gh gist create and gh gist edit carry no send, so a gist call is never scanned and a token in its file operands or description is uploaded", killedBy: [GIST_RELEASE_DENIED], edits: [swap(OPERATIONS, gistRow("create"), noSend(gistRow("create"))), swap(OPERATIONS, gistRow("edit"), noSend(gistRow("edit")))] },
  { id: "m302-a-release-write-is-not-a-send", mutant: "M302", defect: "the rows of gh release create, edit and upload carry no send, so the release ask is the only answer and the notes, title and asset files of a release are never scanned", killedBy: [GIST_RELEASE_DENIED], edits: ["create", "edit", "upload"].map((verb) => swap(OPERATIONS, releaseRow(verb), noSend(releaseRow(verb)))) },
  { id: "m432-scoped-merge-with-no-check-stays-ok", mutant: "M432", defect: "the required line stays ok when the merge authority is scoped and the branch has no required check, so doctor says nothing about a scoped merge that no check can stop", killedBy: [SCOPED_NO_CHECK, SCOPED_BOTH], edits: [swap(DOCTOR_CHECK, "facts.requiredChecks.length > 0 || scopedKeys.length === 0", "true")] },
  { id: "m433-doctor-reads-only-the-merge-key", mutant: "M433", defect: "the doctor reads only permissions.merge, so a scoped permissions.auto_merge with no required check is never reported", killedBy: [SCOPED_NO_CHECK, SCOPED_BOTH], edits: [swap(DOCTOR_CHECK, 'const AUTHORITY_KEYS = ["permissions.merge", "permissions.auto_merge"];', 'const AUTHORITY_KEYS = ["permissions.merge"];')] },
  { id: "m434-any-non-ask-authority-fails-the-required-line", mutant: "M434", defect: "the required line fails for every authority other than ask, so a never authority with no required check is reported as an error although it never merges", killedBy: [SCOPED_NEGATIVES], edits: [swap(DOCTOR_CHECK, '.value === "scoped"', '.value !== "ask"')] },
  { id: "m435-own-pulls-lists-every-author", mutant: "M435", defect: "openPullsOfMine lists the open pull requests of every author, so the remote-only rows of worktree list show other people's branches", killedBy: [OWN_PULLS_LISTS], edits: [swap(OWN_PULLS, "node.author?.login === login && node.isCrossRepository !== true", "node.isCrossRepository !== true")] },
  { id: "m436-own-pulls-lists-fork-pulls", mutant: "M436", defect: "openPullsOfMine lists the pull requests whose branch lives in a fork, so it offers a branch name that this repository does not have", killedBy: [OWN_PULLS_FORKS], edits: [swap(OWN_PULLS, "node.author?.login === login && node.isCrossRepository !== true", "node.author?.login === login")] },
  { id: "m437-own-pulls-reads-one-page", mutant: "M437", defect: "openPullsOfMine stops after the first page of 100, so every open pull request past the hundredth is missing from the list", killedBy: [OWN_PULLS_PAGES, OWN_PULLS_CAP], edits: [swap(OWN_PULLS, "if (pulls.pageInfo.hasNextPage !== true) return Object.freeze(mine);", "return Object.freeze(mine);")] },
  { id: "m438-own-pulls-truncates-quietly", mutant: "M438", defect: "openPullsOfMine returns what it has read when the pages pass its limit, so a long list is cut with no error", killedBy: [OWN_PULLS_CAP], edits: [swap(OWN_PULLS, "throw new Error(`calmer: ${where} has more open pull requests than one read can hold`);", "return Object.freeze(mine);")] },
  { id: "m1000-recent-reviewers-count-every-review", mutant: "M1000", defect: "recentReviewers counts each review and not each pull request, so a person who reviewed one pull request three times is suggested as a regular reviewer", killedBy: [REVIEWED_ONCE_PER_PULL], edits: [swap(REVIEW_HISTORY, "new Set(people.map((who) => who.login))", "people.map((who) => who.login)")] },
  { id: "m1001-recent-reviewers-include-bots", mutant: "M1001", defect: "recentReviewers counts review bots, so Copilot is suggested as a person to ask", killedBy: [REVIEWED_BY_PEOPLE_ONLY], edits: [swap(REVIEW_HISTORY, 'who?.__typename === "User" && ', "who !== null && who !== undefined && ")] },
  { id: "m1002-recent-reviewers-include-the-author", mutant: "M1002", defect: "recentReviewers counts a person who replied to reviews on their own pull request, so the author is suggested as a reviewer of themselves", killedBy: [REVIEWED_BY_PEOPLE_ONLY], edits: [swap(REVIEW_HISTORY, " && who.login !== pull.author?.login", "")] },
  { id: "m741-the-stack-read-counts-the-position-from-zero", mutant: "M741", defect: "the fake gh answers the stack entry of the asked pull request one place early, so a stack read shows entry 1 of 2 for the second pull request", killedBy: [STACK_READ], edits: [swap(STACKS_HANDLER, "stack.pulls.findIndex((pull) => pull.number === number) + 1", "stack.pulls.findIndex((pull) => pull.number === number)")] },
  { id: "m742-the-stack-read-always-has-more-entries", mutant: "M742", defect: "the fake gh answers hasNextPage true for every stack, so the read of a complete stack is reported as partial", killedBy: [STACK_READ], edits: [swap(STACKS_HANDLER, "pageInfo: { hasNextPage: false }", "pageInfo: { hasNextPage: true }")] },
  { id: "m836-a-fork-pull-of-the-viewer-is-never-found", mutant: "M836", defect: "the lookup by branch drops every pull request from a fork, so the status of a contribution never finds its pull request", killedBy: [FORK_PULL_OF_VIEWER], edits: [swap(OWN_PULLS, FORK_FILTER, "node.isCrossRepository !== true")] },
  { id: "m837-a-fork-pull-of-anyone-is-found", mutant: "M837", defect: "the lookup by branch takes a pull request from a fork whoever wrote it, so a stranger's branch of the same name shows as the contribution", killedBy: [FORK_PULL_OF_VIEWER], edits: [swap(OWN_PULLS, FORK_FILTER, "true")] },
  { id: "m839-the-fake-queue-ignores-the-pulls-of-the-fork-flow", mutant: "M839", defect: "the fake merge queue answers only the pull requests seeded for the repository, so a contribution made through the fork flow never has a pull request in a scenario", killedBy: [FORK_FLOW_PULLS], edits: [swap(QUEUE_HANDLER, "const made = world.contrib?.pulls?.[slug];", "const made = undefined;")] },
  { id: "m990-the-guard-module-exports-a-reader-that-no-script-imports", mutant: "M990", defect: "the guard table module exports a reader of the dump sources that no script imports, so its dead export grows back", killedBy: [GUARD_EXPORTS], edits: [swap(GUARD_INDEX, GUARD_PATTERNS_EXPORT, `${GUARD_PATTERNS_EXPORT}\nexport const sources = () => load().sources;`)] },
  { id: "m991-the-generator-keeps-the-action-prefix-of-a-pull-request-step", mutant: "M991", defect: "the generator derives its pull request steps from the lock reasons but keeps the pr- prefix of each action name, so no pr row in the table has a valid step", killedBy: [GUARD_STEPS_ACCEPTED], edits: [swap(CLASSIFY, STEP_DERIVATION, 'const PR_ROW_STEPS = Object.freeze(PR_STEPS.map((action) => action));')] },
  { id: "m992-the-generator-holds-its-own-list-of-pull-request-steps", mutant: "M992", defect: "the generator holds a hand-kept list of pull request steps again instead of deriving it from the lock reasons, so the two lists can drift", killedBy: [GUARD_STEPS_SOURCE], edits: [swap(CLASSIFY, STEP_DERIVATION, STEP_LITERAL)] },
  { id: "m1016-the-snapshot-carries-the-decision-word-of-the-host", mutant: "M1016", defect: "the GitHub snapshot gives the review decision in the words of the host, so a reader of the neutral shape never sees approved, changes_requested or review_required", killedBy: [CONTRACT_SNAPSHOT], edits: [swap(GITHUB_SNAPSHOT, 'decision: mapped(mapping.decision, pull.reviewDecision, "none")', 'decision: pull.reviewDecision ?? "none"')] },
  { id: "m1016-the-snapshot-carries-the-merge-state-word-of-the-host", mutant: "M1016", defect: "the GitHub snapshot gives the merge state in the words of the host, so clean, blocked and conflicts never reach a reader of the neutral shape", killedBy: [CONTRACT_SNAPSHOT], edits: [swap(GITHUB_SNAPSHOT, 'mergeState: mapped(mapping.mergeState, pull.mergeStateStatus, "unknown")', 'mergeState: pull.mergeStateStatus ?? "unknown"')] },
  { id: "m1016-the-snapshot-carries-the-review-state-word-of-the-host", mutant: "M1016", defect: "the GitHub snapshot gives the state of each review in the words of the host, so an approval is not read as approved", killedBy: [CONTRACT_SNAPSHOT], edits: [swap(GITHUB_SNAPSHOT, 'state: mapped(mapping.reviewState, review.state, "pending")', "state: review.state")] },
  { id: "m1016-the-snapshot-carries-the-check-result-word-of-the-host", mutant: "M1016", defect: "the GitHub snapshot gives the result of a check run in the words of the host, so a passed check is not read as success", killedBy: [CONTRACT_SNAPSHOT], edits: [swap(GITHUB_SNAPSHOT, 'mapped(ctx.mapping.checkResult, node.conclusion, "failure")', "node.conclusion")] },
  { id: "m1016-the-snapshot-carries-the-permission-word-of-the-host", mutant: "M1016", defect: "the GitHub snapshot gives the permission of the viewer in the words of the host, so a reader of the neutral shape never sees write or read", killedBy: [CONTRACT_SNAPSHOT], edits: [swap(GITHUB_SNAPSHOT, 'viewerPermission: mapped(mapping.viewerPermission, repository.viewerPermission, "read")', "viewerPermission: repository.viewerPermission")] },
  { id: "m1016-the-snapshot-carries-the-actor-type-of-the-host-as-the-kind-of-a-person", mutant: "M1016", defect: "the GitHub snapshot gives the kind of a person as the actor type of the host, so a human is User and a bot is Bot in a reader of the neutral shape", killedBy: [CONTRACT_SNAPSHOT], edits: [swap(GITHUB_SNAPSHOT, 'kind: mapped(ctx.mapping.personKind, actor.__typename, "unknown")', "kind: actor.__typename")] },
  { id: "m1385-the-merge-ignores-the-attention-verdict", mutant: "M1385", defect: "calmer merge goes ahead when the attention verdict is not ready, so a human's changes requested or an open gate thread does not stop a merge under ask or scoped", killedBy: [MERGE_REFUSED, MERGE_GATE_NAMED], edits: [swap(MERGE_COMMAND, "if (!gate.ready) return stop(", "if (false) return stop(")] },
  { id: "m1386-the-merge-evidence-hides-the-outcomes-that-block", mutant: "M1386", defect: "calmer merge prints no outcomes line, so the evidence of an ask never shows which reviewer or gate blocks the merge", killedBy: [MERGE_REFUSED, MERGE_GATE_NAMED], edits: [swap(OUTCOME_GATE, 'const shown = found.outcomes.filter((outcome) => outcome.state !== "green");', "const shown = [];")] },
  { id: "m1387-the-merge-refusal-gives-no-reason", mutant: "M1387", defect: "calmer merge refuses on the attention verdict without saying why, so the user is not told who asked for changes", killedBy: [MERGE_REFUSED, MERGE_GATE_NAMED], edits: [swap(OUTCOME_GATE, 'reasons: found.verdict === "ready" ? [] : [reasonOf(found)]', "reasons: []")] },
  { id: "m1388-the-merge-goes-ahead-on-a-reviewer-map-that-fails-validation", mutant: "M1388", defect: "calmer merge judges with an empty reviewer set when the configured reviewer map fails validation, so a bad entry hides the reviewers that owe a verdict", killedBy: [MERGE_BAD_MAP], edits: [swap(MERGE_COMMAND, "if (inputs.problems.length > 0) return stop(", "if (false) return stop(")] },
  { id: "m1240-no-push-record-counts-as-waited", mutant: "M1240", defect: "a pull request with no push record from the host counts as having waited 14 days, so a forged commit date or a repository without checks passes the scoped wait", killedBy: [PUSH_FORGED_DATE], edits: [swap(PUSH_SCOPE_FACTS, "waitMet: pushed !== null && now()", "waitMet: pushed === null || now()")] },
  { id: "m1241-a-check-suite-of-another-commit-counts-as-a-push", mutant: "M1241", defect: "a check suite for another commit counts as a push of this head, so a commit pushed earlier to another branch passes the wait", killedBy: [PUSH_STRANGERS], edits: [swap(PUSH_SCOPE_FACTS, "suite.nextSha === headSha", "suite.nextSha !== undefined")] },
  { id: "m1241-a-force-push-of-another-commit-counts-as-a-push", mutant: "M1241", defect: "a force push of another commit counts as a push of this head, so any force push of the branch counts", killedBy: [PUSH_STRANGERS], edits: [swap(PUSH_SCOPE_FACTS, "event.oid === headSha", "event.oid !== undefined")] },
  { id: "m1242-the-earliest-push-record-sets-the-wait", mutant: "M1242", defect: "the earliest push record of the head sets the wait instead of the latest, so a later push of the same commit does not restart it", killedBy: [PUSH_LATEST], edits: [swap(PUSH_SCOPE_FACTS, "record.ms > best.ms", "record.ms < best.ms")] },
  { id: "m1243-the-scope-read-asks-for-the-commit-date-again", mutant: "M1243", defect: "the scope read asks for the commit date again, so the date a committer sets is back in the answer the wait is read from", killedBy: [PUSH_FIRST_READ], edits: [swap(PUSH_SCOPE_FACTS, "commit{message statusCheckRollup", "commit{message committedDate statusCheckRollup")] },
  { id: "m1244-the-wait-boundary-is-open", mutant: "M1244", defect: "a head pushed exactly 14 days ago has not waited long enough, so the boundary day is lost", killedBy: [PUSH_BOUNDARY], edits: [swap(PUSH_SCOPE_FACTS, ">= WAIT_DAYS * DAY_MS", "> WAIT_DAYS * DAY_MS")] },
  { id: "m1745-the-issue-close-row-is-no-send", mutant: "M1745", defect: "the gh issue close row is not a send row, so the comment of gh issue close -c is never scanned for a secret", killedBy: [CLOSING_SENDS], edits: [swap(OPERATIONS, '"step":"close","issue":true,"send":true}', '"step":"close","issue":true}')] },
  { id: "m1746-the-issue-reopen-row-is-no-send", mutant: "M1746", defect: "the gh issue reopen row is not a send row, so the comment of gh issue reopen -c is never scanned for a secret", killedBy: [CLOSING_SENDS], edits: [swap(OPERATIONS, '"step":"reopen","issue":true,"send":true}', '"step":"reopen","issue":true}')] },
  { id: "m1747-the-pr-close-row-is-no-send", mutant: "M1747", defect: "the gh pr close row is not a send row, so the comment of gh pr close -c is never scanned for a secret", killedBy: [CLOSING_SENDS], edits: [swap(OPERATIONS, '"step":"close","send":true}', '"step":"close"}')] },
  { id: "m1748-the-pr-reopen-row-is-no-send", mutant: "M1748", defect: "the gh pr reopen row is not a send row, so the comment of gh pr reopen -c is never scanned for a secret", killedBy: [CLOSING_SENDS], edits: [swap(OPERATIONS, '"step":"reopen","send":true}', '"step":"reopen"}')] },
  { id: "m1749-the-pr-merge-row-is-no-send", mutant: "M1749", defect: "the gh pr merge row is not a send row, so the subject and body of gh pr merge -t -b are never scanned for a secret", killedBy: [CLOSING_SENDS], edits: [swap(OPERATIONS, '"unless":[{"optionAny":["auto"]}],"send":true}', '"unless":[{"optionAny":["auto"]}]}')] },
  { id: "m1800-the-pr-merge-auto-row-is-no-send", mutant: "M1800", defect: "the gh pr merge --auto row is not a send row, so the subject and body of an auto-merge are never scanned for a secret", killedBy: [CLOSING_SENDS], edits: [swap(OPERATIONS, '"when":[{"optionAny":["auto"]}],"send":true}', '"when":[{"optionAny":["auto"]}]}')] },
];
