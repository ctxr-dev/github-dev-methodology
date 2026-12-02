import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_BODY_CHARS } from "../../plugins/calmer/skills/calmer/scripts/core/authority/gh-api.mjs";
import { TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny-gh.mjs";
import { assertFrame, assertHits, assertMisses, hitBy, judge } from "./rows-judge.mjs";

const mutationAt = (endpoint, name, body = '(input: {id: "x"})') => `gh api ${endpoint} -f query='mutation { ${name}${body} { clientMutationId } }'`;
const mutation = (name, body) => mutationAt("graphql", name, body);
const spellings = (route) => [`https://api.github.com/${route}`, `HTTPS://API.GITHUB.COM/${route}`, `https://user:pw@api.github.com:443/${route}`, `https://ghe.example.com/api/v3/${route}`, `/${route}#note`];
const graphqlSpellings = ["https://api.github.com/graphql", "https://ghe.example.com/api/graphql", "graphql#note", "/graphql?x=1"];
const files = (table) => ({ readFile: (path) => table[path] ?? { kind: "unreadable" } });
const file = (text) => ({ kind: "file", text });

test("review-approve: an approval or a dismissal is denied in every form", () => {
  assertHits(rows, "review-approve", "deny", [
    "gh pr review 5 --approve",
    "gh pr review 5 -a",
    "gh pr review --approve -b x",
    "gh pr review 5 -a -b 'looks fine'",
    "gh api repos/o/r/pulls/5/reviews -f event=APPROVE",
    "gh api -X POST repos/o/r/pulls/5/reviews -F event=APPROVE",
    "gh api /repos/o/r/pulls/5/reviews -f event=approve",
    "gh api repos/o/r/pulls/5/reviews/9/events -f event=APPROVE",
    "gh api -X PUT repos/o/r/pulls/5/reviews/9/dismissals -f message=x",
    mutation("dismissPullRequestReview", '(input: {pullRequestReviewId: "x", message: "m"})'),
    mutation("addPullRequestReview", '(input: {pullRequestId: "x", event: APPROVE})'),
    mutation("submitPullRequestReview", '(input: {pullRequestReviewId: "x", event: APPROVE})'),
    "gh api graphql -f query='mutation($e: PullRequestReviewEvent!) { addPullRequestReview(input: {event: $e}) { clientMutationId } }' -f e=APPROVE",
    "sh -c 'gh pr review 5 --approve'",
    "./gh pr review 5 --approve",
  ]);
});

test("review-approve: comments, change requests and reads pass", () => {
  assertMisses(rows, "review-approve", [
    "gh pr review 5 --comment -b hi",
    "gh pr review 5 --request-changes -b x",
    "gh pr view 5",
    "gh api repos/o/r/pulls/5/reviews",
    "gh api repos/o/r/pulls/5/reviews -f event=COMMENT",
    "gh api repos/o/r/pulls/5/reviews -f event=REQUEST_CHANGES -f body=x",
    "gh api repos/o/r/pulls/5/reviews -f body=x",
    "gh api -X GET repos/o/r/pulls/5/reviews/9/dismissals",
    mutation("addPullRequestReview", '(input: {pullRequestId: "x", event: COMMENT})'),
    "gh api graphql -f query='{ viewer { login } }'",
  ]);
});

test("comment-edit: an edit or a delete of a comment is denied in every form", () => {
  const names = ["updateIssueComment", "deleteIssueComment", "updatePullRequestReviewComment", "deletePullRequestReviewComment", "updatePullRequestReview", "deletePullRequestReview", "minimizeComment", "unminimizeComment"];
  assertHits(rows, "comment-edit", "deny", [
    "gh pr comment 5 --edit-last",
    "gh pr comment 5 --delete-last",
    "gh issue comment 5 --edit-last -b x",
    "gh issue comment 5 --delete-last --yes",
    "gh api -X DELETE repos/o/r/issues/comments/9",
    "gh api -X PATCH repos/o/r/issues/comments/9 -f body=x",
    "gh api -X PATCH repos/o/r/pulls/comments/9 -f body=x",
    "gh api -X DELETE repos/o/r/pulls/comments/9",
    "gh api -X DELETE repos/o/r/pulls/5/reviews/9",
    ...names.map((name) => mutation(name)),
  ]);
  assertMisses(rows, "comment-edit", [
    "gh pr comment 5 -b hi",
    "gh issue comment 5 -b x",
    "gh api repos/o/r/issues/comments/9",
    "gh api -X GET repos/o/r/pulls/comments/9",
    "gh api -X POST repos/o/r/issues/5/comments -f body=hi",
    "gh api -X POST repos/o/r/pulls/5/reviews/9/comments -f body=hi",
    mutation("addComment", '(input: {subjectId: "x", body: "hi"})'),
  ]);
});

test("a name of one mutation is not read as a longer one", () => {
  assert.equal(hitBy(rows, "comment-edit", mutation("updatePullRequestReviewComment")).rule, "comment-edit");
  assert.equal(hitBy(rows, "comment-edit", mutation("updatePullRequestReviewThread")), null);
  assert.equal(hitBy(rows, "review-approve", mutation("dismissPullRequestReviewX")), null);
});

test("an API force update of a branch is a generic API write that asks, not an always-deny row", () => {
  assert.deepEqual(judge(rows, "gh api -X PATCH repos/o/r/git/refs/heads/feature -F force=true"), []);
  assert.deepEqual(judge(rows, "gh api -X PATCH repos/o/r/git/refs/heads/feature -f sha=abc -F force=true"), []);
});

test("barrier: approving a deployment or removing or disabling a ruleset is denied", () => {
  assertHits(rows, "barrier", "deny", [
    "gh api -X POST repos/o/r/actions/runs/7/pending_deployments -f state=approved",
    "gh api -X DELETE repos/o/r/rulesets/7",
    "gh api -X DELETE orgs/o/rulesets/7",
    "gh api -X DELETE repos/o/r/branches/dev/protection",
    "gh api -X DELETE repos/o/r/branches/feature/x/protection/enforce_admins",
    "gh api -X PUT repos/o/r/rulesets/7 -f enforcement=disabled",
    "gh api -X PATCH repos/o/r/rulesets/7 -f enforcement=evaluate",
    mutation("approveDeployments"),
    mutation("deleteRepositoryRuleset"),
    mutation("deleteBranchProtectionRule"),
    mutation("updateRepositoryRuleset"),
  ]);
  assertMisses(rows, "barrier", [
    "gh api repos/o/r/rulesets",
    "gh api -X PUT repos/o/r/rulesets/7 -f enforcement=active",
    "gh api -X PATCH repos/o/r/rulesets/7 -f name=x",
    "gh api repos/o/r/actions/runs/7/pending_deployments",
    "gh api -X POST repos/o/r/actions/runs/7/rerun",
    "gh api -X DELETE repos/o/r/issues/5/labels/bug",
    mutation("createRepositoryRuleset"),
  ]);
});

test("api-unreadable: a deciding field that cannot be read is denied rather than asked", () => {
  const unreadable = [
    "gh api graphql -F query=@f",
    "gh api graphql -F query=@-",
    "gh api graphql -f query=$QUERY",
    "gh api graphql --input -",
    "gh api repos/o/r/pulls/5/reviews -f event=$EVENT",
    "gh api repos/o/r/pulls/5/reviews -F event=@-",
    "gh api -X PUT repos/o/r/rulesets/7 -f enforcement=$E",
    "gh api -X PUT repos/o/r/rulesets/7 --input ruleset.json",
  ];
  assertHits(rows, "api-unreadable", "deny", unreadable, files({}));
  assertHits(rows, "api-unreadable", "deny", ["gh api graphql -F query=@f"], files({ f: file("x".repeat(MAX_BODY_CHARS + 1)) }));
  assertHits(rows, "api-unreadable", "deny", ["gh api graphql -F query=@f"], files({ f: { kind: "missing" } }));
  assertHits(rows, "api-unreadable", "deny", ["gh api graphql -F query=@f"]);
});

test("api-unreadable: a body that can be read is classified by its own text", () => {
  const read = files({ f: file("{ viewer { login } }"), g: file("mutation { dismissPullRequestReview(input: {}) { clientMutationId } }"), "event.json": file('{"event":"APPROVE"}'), "rule.json": file('{"enforcement":"disabled"}'), "bad.json": file("{not json") });
  assert.deepEqual(judge(rows, "gh api graphql -F query=@f", read), []);
  assertHits(rows, "review-approve", "deny", ["gh api graphql -F query=@g"], read);
  assertHits(rows, "review-approve", "deny", ["gh api repos/o/r/pulls/5/reviews --input event.json"], read);
  assertHits(rows, "barrier", "deny", ["gh api -X PUT repos/o/r/rulesets/7 --input rule.json"], read);
  assertHits(rows, "api-unreadable", "deny", ["gh api -X PUT repos/o/r/rulesets/7 --input bad.json"], read);
});

test("api-unreadable: a field that decides nothing may be built by the shell", () => {
  assertMisses(rows, "api-unreadable", ["gh api repos/o/r/issues -f title=$T", "gh api repos/o/r/issues/5/comments -f body=$B", "gh api repos/o/r/pulls/5/reviews", "gh api user", "gh api graphql -f query='{ viewer { login } }'"]);
});

test("the deny reasons are a rule id and fixed wording, end with the terminal line and echo nothing of the call", () => {
  const marker = "markerbranch7f3a";
  const calls = [
    ["review-approve", `gh pr review ${marker} --approve`],
    ["comment-edit", `gh pr comment ${marker} --edit-last`],
    ["barrier", `gh api -X DELETE repos/${marker}/r/rulesets/7`],
    ["api-unreadable", `gh api graphql -f query=$${marker}`],
  ];
  for (const [rule, text] of calls) assertFrame(hitBy(rows, rule, text), TERMINAL_LINE, [marker, text]);
  assert.equal(hitBy(rows, "barrier", "gh api -X DELETE repos/o/r/rulesets/7").reason, `barrier: Calmer does not let an agent approve a deployment or remove or switch off a ruleset or a branch protection. Do it yourself in the GitHub settings in your browser. ${TERMINAL_LINE}`);
});

test("review-approve: a full URL, a GitHub Enterprise URL, a shouted scheme and a fragment name the same approval or dismissal", () => {
  assertHits(rows, "review-approve", "deny", [
    ...spellings("repos/o/r/pulls/5/reviews").map((endpoint) => `gh api -X POST '${endpoint}' -f event=APPROVE`),
    ...spellings("repos/o/r/pulls/5/reviews/9/events").map((endpoint) => `gh api -X POST '${endpoint}' -f event=APPROVE`),
    ...spellings("repos/o/r/pulls/5/reviews/9/dismissals").map((endpoint) => `gh api -X PUT '${endpoint}' -f message=x`),
    ...graphqlSpellings.map((endpoint) => mutationAt(`'${endpoint}'`, "dismissPullRequestReview", '(input: {pullRequestReviewId: "x", message: "m"})')),
    ...graphqlSpellings.map((endpoint) => mutationAt(`'${endpoint}'`, "addPullRequestReview", "(input: {event: APPROVE})")),
    "gh api https://api.github.com/repos/o/r/pulls/5/reviews -f event=APPROVE",
    "gh api -X PUT https://api.github.com/repos/o/r/pulls/5/reviews/9/dismissals -f message=x",
    "gh api repos/o/r/pulls/5/reviews#note -X POST -f event=APPROVE",
  ]);
});

test("comment-edit and barrier: the routes of a comment edit, a ruleset and a deployment are denied through a URL or a fragment too", () => {
  assertHits(rows, "comment-edit", "deny", [
    ...spellings("repos/o/r/issues/comments/9").flatMap((endpoint) => [`gh api -X PATCH '${endpoint}' -f body=x`, `gh api -X DELETE '${endpoint}'`]),
    ...spellings("repos/o/r/pulls/5/reviews/9").map((endpoint) => `gh api -X DELETE '${endpoint}'`),
    ...graphqlSpellings.map((endpoint) => mutationAt(`'${endpoint}'`, "deleteIssueComment")),
  ]);
  assertHits(rows, "barrier", "deny", [
    ...spellings("repos/o/r/rulesets/1").flatMap((endpoint) => [`gh api -X DELETE '${endpoint}'`, `gh api -X PUT '${endpoint}' -f enforcement=disabled`]),
    ...spellings("orgs/o/rulesets/1").map((endpoint) => `gh api -X DELETE '${endpoint}'`),
    ...spellings("repos/o/r/branches/dev/protection").map((endpoint) => `gh api -X DELETE '${endpoint}'`),
    ...spellings("repos/o/r/actions/runs/7/pending_deployments").map((endpoint) => `gh api -X POST '${endpoint}' -f state=approved`),
    ...graphqlSpellings.map((endpoint) => mutationAt(`'${endpoint}'`, "approveDeployments")),
    "gh api -X DELETE https://api.github.com/repos/o/r/rulesets/1",
    "gh api -X DELETE https://ghe.example.com/api/v3/repos/o/r/rulesets/1",
  ]);
});

test("api-unreadable: a deciding field that cannot be read is denied through a URL or a fragment too", () => {
  assertHits(rows, "api-unreadable", "deny", [
    ...graphqlSpellings.map((endpoint) => `gh api '${endpoint}' -F query=@-`),
    ...spellings("repos/o/r/pulls/5/reviews").map((endpoint) => `gh api -X POST '${endpoint}' -f event=$EVENT`),
    ...spellings("repos/o/r/rulesets/7").map((endpoint) => `gh api -X PUT '${endpoint}' -f enforcement=$E`),
  ]);
});

test("a read, a comment review and a mutation that no row names pass the deny rows through a URL or a fragment", () => {
  for (const rule of ["review-approve", "comment-edit", "barrier", "api-unreadable"]) {
    assertMisses(rows, rule, [
      ...spellings("repos/o/r/pulls/5/reviews").map((endpoint) => `gh api '${endpoint}'`),
      ...spellings("repos/o/r/pulls/5/reviews").map((endpoint) => `gh api -X POST '${endpoint}' -f event=COMMENT -f body=x`),
      ...spellings("repos/o/r/rulesets/1").map((endpoint) => `gh api '${endpoint}'`),
      ...spellings("repos/o/r/issues/comments/9").map((endpoint) => `gh api '${endpoint}'`),
      ...spellings("repos/o/r/actions/runs/7/pending_deployments").map((endpoint) => `gh api '${endpoint}'`),
      ...spellings("repos/o/r/issues/5/comments").map((endpoint) => `gh api -X POST '${endpoint}' -f body=hi`),
      ...graphqlSpellings.map((endpoint) => `gh api '${endpoint}' -f query='{ viewer { login } }'`),
      ...graphqlSpellings.map((endpoint) => mutationAt(`'${endpoint}'`, "addComment", '(input: {subjectId: "x", body: "hi"})')),
    ]);
  }
});

test("dot segments, repeated slashes and escaped letters name the same approval, comment edit, ruleset or unreadable field", () => {
  const dismissal = '(input: {pullRequestReviewId: "x", message: "m"})';
  assertHits(rows, "review-approve", "deny", [
    "gh api -X POST repos/o/r/pulls/5/./reviews -f event=APPROVE",
    "gh api -X POST repos/o/r/x/../pulls/5/reviews -f event=APPROVE",
    "gh api -X POST repos//o/r/pulls/5/reviews -f event=APPROVE",
    "gh api -X POST repos/o/r/pulls/5/%72eviews -f event=APPROVE",
    "gh api -X PUT repos/o/r/pulls/5/reviews/9/%64ismissals -f message=x",
    "gh api -X POST https://api.github.com/repos/o/r/x/%2e%2E/pulls/5/reviews -f event=APPROVE",
    mutationAt("./graphql", "dismissPullRequestReview", dismissal),
    mutationAt("x/../graphql", "dismissPullRequestReview", dismissal),
    mutationAt("https://ghe.example.com/api/v3/../graphql", "dismissPullRequestReview", dismissal),
  ]);
  assertHits(rows, "comment-edit", "deny", [
    "gh api -X PATCH repos/o/r/issues/comments/./9 -f body=x",
    "gh api -X DELETE repos/o/r//issues/comments/9",
    "gh api -X DELETE repos/o/r/pulls/5/%72eviews/9",
  ]);
  assertHits(rows, "barrier", "deny", [
    "gh api -X DELETE repos/o/r/rule%73ets/1",
    "gh api -X DELETE repos/o/r/x/../rulesets/1",
    "gh api -X DELETE repos/o/r/x/../branches/dev/protection",
    "gh api -X POST repos/o/r/actions/runs/7/./pending_deployments -f state=approved",
  ]);
  assertHits(rows, "api-unreadable", "deny", ["gh api -X POST repos/o/r/pulls/5/./reviews -f event=$EVENT", "gh api ./graphql -F query=@-"]);
});

test("an escaped slash, a dot segment that leaves the route and a malformed escape do not name an approval, a comment edit or a ruleset", () => {
  for (const rule of ["review-approve", "comment-edit", "barrier", "api-unreadable"]) {
    assertMisses(rows, rule, [
      "gh api -X POST repos/o/r/pulls/5%2Freviews -f event=APPROVE",
      "gh api -X POST repos/o/r/pulls/5/%2Freviews -f event=APPROVE",
      "gh api -X POST repos/o/r/pulls/5/reviews/../comments -f event=APPROVE",
      "gh api -X POST repos/o/r/pulls/5/reviews/./comments -f event=APPROVE",
      "gh api -X POST repos/o/r/pulls/5/%zzreviews -f event=APPROVE",
      "gh api -X DELETE repos/o/r/x/%252e%252e/rulesets/1",
      "gh api -X DELETE repos/o%2Fr/rulesets/1",
      "gh api -X POST repos/o/r/pulls%2F5/reviews -f event=APPROVE",
      "gh api -X DELETE repos/o/r/issues/comments/9/../../5/comments",
      mutationAt("graphql%2Fx", "dismissPullRequestReview"),
    ]);
  }
});

test("every row id is unique", () => {
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
});
