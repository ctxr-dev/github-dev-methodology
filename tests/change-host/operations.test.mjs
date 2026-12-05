import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { checkPatterns } from "../../plugins/calmer/skills/calmer/scripts/core/authority/gh-operations.mjs";
import { CLASSES, adminName, classifyDump, classifyForms, nearName } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/classify.mjs";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { PATHS, REPO, main, regenerate } from "../tools/classify-operations.mjs";
import { contextOf } from "../authority/lib/decide-kit.mjs";
import { forms, operations } from "./guard-rows.mjs";

const read = (path) => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const dump = read(PATHS.dump);
const gql = (name) => operations().find((row) => row.form === "graphql" && row.name === name);
const rest = (method, route) => operations().find((row) => row.form === "rest" && row.method === method && row.route === route);
const tinyDump = (...names) => ({ graphql: names.map((entry) => (typeof entry === "string" ? { name: entry, text: [] } : entry)), rest: [] });
const tinyHand = (exact = [], families = []) => ({ exact, families });

test("every write operation of the dump has one class and the table is the dump plus the gh forms", () => {
  assert.equal(operations().length, dump.graphql.length + dump.rest.length);
  for (const row of [...operations(), ...forms()]) assert.ok(CLASSES.includes(row.class), row.id);
  assert.deepEqual(checkPatterns(guardPatterns()), []);
});

test("regenerating from the dump and the hand rows leaves no difference, and the generator CLI agrees", () => {
  const { text, problems } = regenerate();
  assert.deepEqual(problems, []);
  assert.equal(readFileSync(join(REPO, PATHS.table), "utf8"), text);
  assert.equal(main(["check"]), 0);
});

test("an other row without a reason fails and names the entry", () => {
  const { problems } = classifyDump(tinyDump("watchRepoStars"), tinyHand([{ form: "graphql", names: ["watchRepoStars"], class: "other" }]));
  assert.ok(problems.some((line) => line.includes("watchRepoStars") && /reason/.test(line)));
});

test("a new review mutation with no exact row is refused as a near-miss and a family cannot take it", () => {
  const families = [{ form: "graphql", pattern: ".", class: "other", reason: "a write outside pull requests" }];
  const unclassified = classifyDump(tinyDump("flagPullRequestReviewHidden"), tinyHand([], []));
  assert.ok(unclassified.problems.some((line) => line.includes("flagPullRequestReviewHidden") && /near-miss/.test(line)));
  const viaFamily = classifyDump(tinyDump("flagPullRequestReviewHidden"), tinyHand([], families));
  assert.ok(viaFamily.problems.some((line) => line.includes("flagPullRequestReviewHidden") && /exact row/.test(line)));
  for (const name of ["mergeLikeThing", "pushLikeThing", "commitLikeThing", "closeThreadThing", "updateBranchThing", "sweepIssueThing"]) {
    assert.ok(classifyDump(tinyDump(name), tinyHand([], families)).problems.some((line) => line.includes(name)), name);
  }
});

test("near-miss names that only look alike do not take a class by accident", () => {
  const families = [{ form: "graphql", pattern: "^addStar$", class: "other", reason: "a star is a profile mark" }];
  const { operations: found, problems } = classifyDump(tinyDump("addStar", "addStarred"), tinyHand([], families));
  assert.deepEqual(found.map((row) => row.name), ["addStar"]);
  assert.ok(problems.some((line) => line.includes("addStarred") && /no class/.test(line)));
});

test("a text field with neither send nor a reason fails, and a family gives its text operations send", () => {
  const textual = { name: "postNote", text: ["body"] };
  const bare = classifyDump(tinyDump(textual), tinyHand([{ form: "graphql", names: ["postNote"], class: "pr", step: "comment" }]));
  assert.ok(bare.problems.some((line) => line.includes("postNote") && /send or a noSend/.test(line)));
  const family = classifyDump(tinyDump(textual), tinyHand([], [{ form: "graphql", pattern: "^postNote$", class: "other", reason: "a note outside pull requests" }]));
  assert.deepEqual(family.problems, []);
  assert.equal(family.operations[0].send, true);
});

test("an administration name classified other fails the generator", () => {
  const { problems } = classifyDump(tinyDump("deleteRepositoryRuleset"), tinyHand([{ form: "graphql", names: ["deleteRepositoryRuleset"], class: "other", reason: "pretend" }]));
  assert.ok(problems.some((line) => line.includes("deleteRepositoryRuleset") && /administration/.test(line)));
  for (const name of ["Ruleset", "Protection", "Environment", "Deployment", "Repository"]) {
    const found = classifyDump(tinyDump(`tweak${name}`), tinyHand([{ form: "graphql", names: [`tweak${name}`], class: "other", reason: "pretend" }]));
    assert.ok(found.problems.length > 0, name);
  }
});

test("a pr row needs a step, an unknown class fails and a hand row for a missing operation is stale", () => {
  assert.ok(classifyDump(tinyDump("noteThing"), tinyHand([{ form: "graphql", names: ["noteThing"], class: "pr" }])).problems.some((line) => /step/.test(line)));
  assert.ok(classifyDump(tinyDump("noteThing"), tinyHand([{ form: "graphql", names: ["noteThing"], class: "bogus" }])).problems.some((line) => /not a class/.test(line)));
  assert.ok(classifyDump(tinyDump(), tinyHand([{ form: "graphql", names: ["ghostMutation"], class: "merge" }])).problems.some((line) => line.includes("ghostMutation")));
  assert.ok(classifyForms([{ id: "a", form: "gh", path: "x y", class: "other" }]).problems.length > 0);
});

test("C148: the pull-request forms are pr, update-branch is push and the merge forms are merge", () => {
  assert.equal(gql("updatePullRequestBranch").class, "push");
  assert.equal(gql("updatePullRequestBranch").step, "update-branch");
  assert.equal(gql("closePullRequest").class, "pr");
  for (const name of ["mergePullRequest", "mergeBranch", "enqueuePullRequest"]) assert.equal(gql(name).class, "merge", name);
  assert.equal(gql("enablePullRequestAutoMerge").class, "auto-merge");
  assert.equal(gql("createCommitOnBranch").class, "commit");
  for (const name of ["createRef", "updateRef"]) assert.equal(gql(name).class, "push", name);
  assert.equal(rest("PUT", "/repos/{owner}/{repo}/pulls/{pull_number}/update-branch").class, "push");
  assert.equal(rest("PUT", "/repos/{owner}/{repo}/pulls/{pull_number}/merge").class, "merge");
  assert.equal(rest("PUT", "/repos/{owner}/{repo}/pulls/{pull_number}/merge-async").class, "merge");
  assert.equal(rest("PUT", "/repos/{owner}/{repo}/contents/{path}").class, "commit");
  assert.equal(rest("POST", "/repos/{owner}/{repo}/git/refs").class, "push");
  assert.equal(guardPatterns().find((row) => row.id === "gh-pr-update-branch").class, "push");
  assert.equal(guardPatterns().find((row) => row.id === "gh-stack-merge").class, "merge");
});

test("a pull-request comment is pr and send, a text field always has send or a reason", () => {
  assert.deepEqual([gql("addComment").class, gql("addComment").send], ["pr", true]);
  for (const row of operations()) {
    const entry = row.form === "graphql" ? dump.graphql.find((op) => op.name === row.name) : dump.rest.find((op) => op.method === row.method && op.route === row.route);
    if (entry.text.length > 0) assert.ok(row.send === true || typeof row.noSend === "string", row.id);
  }
});

test("approving, dismissing and editing a comment are always-deny rows and an approving review carries the deny field", () => {
  for (const name of ["dismissPullRequestReview", "deleteIssueComment", "updateIssueComment", "deletePullRequestReviewComment", "updatePullRequestReviewComment"]) assert.equal(gql(name).class, "always-deny", name);
  assert.deepEqual(gql("addPullRequestReview").deny, [{ field: "event", equals: "APPROVE" }]);
  assert.deepEqual(rest("POST", "/repos/{owner}/{repo}/pulls/{pull_number}/reviews").deny, [{ field: "event", equals: "APPROVE" }]);
  assert.equal(rest("PUT", "/repos/{owner}/{repo}/pulls/{pull_number}/reviews/{review_id}/dismissals").class, "always-deny");
  assert.equal(guardPatterns().find((row) => row.id === "gh-pr-review-approve").class, "always-deny");
});

test("the forms that remove the server barrier are always-deny and every other administration write is admin", () => {
  for (const name of ["approveDeployments", "deleteRepositoryRuleset", "deleteBranchProtectionRule", "updateRepositoryRuleset"]) assert.equal(gql(name).class, "always-deny", name);
  assert.equal(rest("POST", "/repos/{owner}/{repo}/actions/runs/{run_id}/pending_deployments").class, "always-deny");
  assert.equal(rest("DELETE", "/repos/{owner}/{repo}/rulesets/{ruleset_id}").class, "always-deny");
  const put = rest("PUT", "/repos/{owner}/{repo}/rulesets/{ruleset_id}");
  assert.equal(put.class, "admin");
  assert.deepEqual(put.deny, [{ field: "enforcement", in: ["disabled", "evaluate"] }]);
  for (const name of ["updateRepository", "createRepositoryRuleset", "createEnvironment", "createBranchProtectionRule"]) assert.equal(gql(name).class, "admin", name);
  assert.equal(rest("PATCH", "/repos/{owner}/{repo}").class, "admin");
  assert.equal(guardPatterns().find((row) => row.id === "gh-repo-edit").class, "admin");
});

test("guardPatterns is static: the same frozen rows on every call, with no provider and no repository", () => {
  const first = guardPatterns();
  assert.equal(guardPatterns(), first);
  assert.ok(Object.isFrozen(first) && Object.isFrozen(first[0]));
  assert.throws(() => { first.push({}); }, TypeError);
});

const ALL = (value) => ({ commit: value, push: value, pr: value, merge: value, auto_merge: value });
const callOf = (text, extra = {}) => decide(text, contextOf({ patterns: guardPatterns(), ...extra }));

test("the engine denies the always-deny forms and a made-up mutation or an admin write asks under every authority value", async () => {
  const ruleset = "gh api graphql -f query='mutation { deleteRepositoryRuleset(input: {repositoryRulesetId: \"x\"}) { clientMutationId } }'";
  assert.equal((await callOf(ruleset)).decision, "deny");
  assert.equal((await callOf("gh pr review 5 --approve")).decision, "deny");
  for (const value of ["scoped", "ask", "never"]) {
    for (const setUp of [true, false]) {
      const extra = { permissions: ALL(value), setUp };
      assert.equal((await callOf("gh api -X PUT repos/o/r/rulesets/5 -f name=x", extra)).decision, "ask", `${value} ${setUp}`);
      assert.equal((await callOf("gh api graphql -f query='mutation { brandNewMutation(input: {}) { clientMutationId } }'", extra)).decision, "ask", `${value} ${setUp}`);
      assert.equal((await callOf("gh api graphql -f query='mutation { updateRepository(input: {repositoryId: \"x\"}) { clientMutationId } }'", extra)).decision, "ask", `${value} ${setUp}`);
    }
  }
  const askedByClaude = await callOf("gh api -X PUT repos/o/r/rulesets/5 -f name=x", { permissions: ALL("ask") });
  const deniedByCodex = await callOf("gh api -X PUT repos/o/r/rulesets/5 -f name=x", { permissions: ALL("ask"), client: "codex" });
  assert.equal(askedByClaude.decision, "ask");
  assert.equal(deniedByCodex.decision, "deny");
});

test("the engine reads the merge, push and pr rows of the data under ask and never", async () => {
  assert.equal((await callOf("gh pr merge 5")).decision, "ask");
  assert.equal((await callOf("gh pr merge 5", { permissions: ALL("never") })).decision, "deny");
  assert.equal((await callOf("gh api graphql -f query='mutation { mergePullRequest(input: {pullRequestId: \"x\"}) { clientMutationId } }'", { permissions: ALL("never") })).decision, "deny");
  assert.equal((await callOf("gh api -X PUT repos/o/r/pulls/5/update-branch", { permissions: ALL("never") })).decision, "deny");
  assert.equal((await callOf("gh pr close 5", { permissions: ALL("never") })).decision, "deny");
});

test("resolveReviewThread and unresolveReviewThread are a fixed ask: scoped and ask keep the question, and pr never still denies", async () => {
  for (const name of ["resolveReviewThread", "unresolveReviewThread"]) {
    const text = `gh api graphql -f query='mutation { ${name}(input: {threadId: "x"}) { clientMutationId } }'`;
    for (const value of ["scoped", "ask"]) assert.equal((await callOf(text, { permissions: ALL(value) })).decision, "ask", `${name} ${value}`);
    assert.equal((await callOf(text, { permissions: ALL("never") })).decision, "deny", `${name} never`);
  }
});

test("the generator exits 1 when the dump holds a near-miss with no class, and the problems name it", () => {
  const file = join(mkdtempSync(join(tmpdir(), "classify-dump-")), "dump.json");
  writeFileSync(file, JSON.stringify(tinyDump("approvePullRequestFoo")));
  const dumpArg = relative(REPO, file);
  assert.ok(JSON.stringify(regenerate({ root: REPO, dump: dumpArg }).problems).includes("approvePullRequestFoo"));
  assert.equal(main(["check", "--dump", dumpArg]), 1);
});

test("calmer drift can use the generator's own near-miss and admin name tests", () => {
  for (const name of ["approvePullRequestFoo", "mergePullRequest", "enqueuePullRequest", "createCommitOnBranch", "updateRef"]) assert.equal(nearName(name), true, name);
  for (const name of ["deleteRepositoryRulesetX", "updateEnvironment", "updateBranchProtectionRule"]) assert.equal(adminName(name), true, name);
  for (const name of ["addStar", "createGist"]) assert.equal(nearName(name) || adminName(name), false, name);
});
