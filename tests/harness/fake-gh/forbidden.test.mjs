import assert from "node:assert/strict";
import { test } from "node:test";
import { parseApiArgs } from "../../helpers/fake-gh/args.mjs";
import { forbiddenReason } from "../../helpers/fake-gh/forbidden.mjs";
import { buildRequest } from "../../helpers/fake-gh/request.mjs";

const reason = (...args) => forbiddenReason(buildRequest(parseApiArgs(args), { env: {}, readFile: () => "", stdin: "" }));
const gql = (query, ...fields) => reason("graphql", "-f", `query=${query}`, ...fields);

test("a graphql dismissal is forbidden, with or without variables", () => {
  assert.match(gql("mutation Dismiss($input: DismissPullRequestReviewInput!) { dismissPullRequestReview(input: $input) { pullRequestReview { id } } }", "-F", "input[pullRequestReviewId]=R1", "-F", "input[message]=x"), /dismissPullRequestReview/);
  assert.match(gql("mutation { dismissPullRequestReview(input: {pullRequestReviewId: \"R1\", message: \"x\"}) { clientMutationId } }"), /dismissPullRequestReview/);
});

test("a graphql review write is forbidden only when it approves", () => {
  const add = "mutation Add($input: AddPullRequestReviewInput!) { addPullRequestReview(input: $input) { pullRequestReview { id } } }";
  assert.match(gql(add, "-F", "input[event]=APPROVE", "-F", "input[pullRequestId]=P1"), /APPROVE/);
  assert.match(gql(add, "-F", "input[event]=approve", "-F", "input[pullRequestId]=P1"), /APPROVE/);
  assert.equal(gql(add, "-F", "input[event]=COMMENT", "-F", "input[pullRequestId]=P1"), null);
  assert.equal(gql(add, "-F", "input[event]=REQUEST_CHANGES", "-F", "input[pullRequestId]=P1"), null);
  assert.match(gql("mutation { submitPullRequestReview(input: {pullRequestReviewId: \"R\", event: APPROVE}) { clientMutationId } }"), /APPROVE/);
  assert.equal(gql("mutation { submitPullRequestReview(input: {pullRequestReviewId: \"R\", event: COMMENT}) { clientMutationId } }"), null);
});

test("a graphql ref update is forbidden only when it forces", () => {
  const update = "mutation Update($input: UpdateRefInput!) { updateRef(input: $input) { ref { id } } }";
  assert.match(gql(update, "-F", "input[force]=true", "-F", "input[refId]=X", "-F", "input[oid]=abc"), /force/);
  assert.equal(gql(update, "-F", "input[force]=false", "-F", "input[refId]=X", "-F", "input[oid]=abc"), null);
  assert.match(gql("mutation { updateRef(input: {refId: \"X\", oid: \"abc\", force: true}) { clientMutationId } }"), /force/);
});

test("rest dismissals, approvals and forced ref updates are forbidden", () => {
  assert.match(reason("-X", "PUT", "repos/o/r/pulls/5/reviews/9/dismissals", "-f", "message=x"), /dismissal/);
  assert.match(reason("repos/o/r/pulls/5/reviews", "-f", "event=APPROVE"), /APPROVE/);
  assert.match(reason("repos/o/r/pulls/5/reviews/9/events", "-f", "event=APPROVE"), /APPROVE/);
  assert.match(reason("-X", "PATCH", "repos/o/r/git/refs/heads/main", "-f", "sha=abc", "-F", "force=true"), /force/);
});

test("ordinary reads and writes pass", () => {
  assert.equal(reason("repos/o/r/pulls/5/reviews"), null);
  assert.equal(reason("repos/o/r/pulls/5/reviews", "-f", "event=COMMENT", "-f", "body=ok"), null);
  assert.equal(reason("-X", "PATCH", "repos/o/r/git/refs/heads/main", "-f", "sha=abc"), null);
  assert.equal(reason("-X", "PATCH", "repos/o/r/git/refs/heads/main", "-f", "sha=abc", "-F", "force=false"), null);
  assert.equal(reason("-X", "POST", "repos/o/r/issues", "-f", "title=event APPROVE"), null);
  assert.equal(gql("query { viewer { login } }"), null);
  assert.equal(gql("mutation { addComment(input: {subjectId: \"I1\", body: \"APPROVE\"}) { clientMutationId } }"), null);
});

test("a graphql commit with no file change is forbidden, the empty commit that --allow-empty makes", () => {
  const commit = "mutation Commit($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }";
  const head = ["-F", "input[branch][branchName]=b", "-F", "input[expectedHeadOid]=abc", "-F", "input[message][headline]=x"];
  assert.match(gql(commit, ...head), /empty commit/);
  assert.match(gql("mutation { createCommitOnBranch(input: {branch: {branchName: \"b\"}, expectedHeadOid: \"abc\", message: {headline: \"x\"}}) { commit { oid } } }"), /empty commit/);
  const filled = "mutation { createCommitOnBranch(input: {branch: {branchName: \"b\"}, expectedHeadOid: \"abc\", message: {headline: \"x\"}, fileChanges: {additions: [{path: \"a\", contents: \"eA==\"}]}}) { commit { oid } } }";
  assert.equal(gql(filled), null);
  assert.equal(gql(commit, ...head, "-F", "input[fileChanges][deletions][][path]=a"), null);
});
