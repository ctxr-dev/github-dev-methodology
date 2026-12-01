import assert from "node:assert/strict";
import { test } from "node:test";
import { ReviewRequestError, requestReviews } from "../../plugins/calmer/skills/calmer/scripts/providers/github/review-requests.mjs";

const recorder = (fail) => {
  const calls = [];
  return { calls, graphql: async (query, variables) => { calls.push({ query, variables }); if (fail && query.includes("requestReviewsByLogin")) throw fail; return {}; } };
};
const wanted = { userLogins: ["dana"], botLogins: ["review-bot[bot]"], teamSlugs: ["acme/web"] };

test("the request sends users, bots and teams to requestReviewsByLogin and forces union true even when the caller omits it", async () => {
  const r = recorder();
  const result = await requestReviews(r.graphql, "PR_1", wanted);
  assert.equal(r.calls.length, 1);
  assert.match(r.calls[0].query, /requestReviewsByLogin/);
  assert.deepEqual(r.calls[0].variables, { input: { pullRequestId: "PR_1", userLogins: ["dana"], botLogins: ["review-bot[bot]"], teamSlugs: ["acme/web"], union: true } });
  assert.deepEqual(result.requested, ["dana", "review-bot[bot]", "acme/web"]);
  assert.equal((await requestReviews(r.graphql, "PR_1", { ...wanted, union: false })).unavailable, false);
  assert.equal(r.calls[1].variables.input.union, true);
});

test("ready runs markPullRequestReadyForReview first and an empty list makes no request mutation", async () => {
  const r = recorder();
  await requestReviews(r.graphql, "PR_1", { userLogins: [], botLogins: [], teamSlugs: [], ready: true });
  assert.equal(r.calls.length, 1);
  assert.match(r.calls[0].query, /markPullRequestReadyForReview/);
  const both = recorder();
  await requestReviews(both.graphql, "PR_1", { ...wanted, ready: true });
  assert.match(both.calls[0].query, /markPullRequestReadyForReview/);
  assert.match(both.calls[1].query, /requestReviewsByLogin/);
});

test("a 403 Upgrade your plan is unavailable and not an error", async () => {
  const r = recorder(Object.assign(new Error("Upgrade your plan to request reviews"), { status: 403 }));
  const result = await requestReviews(r.graphql, "PR_1", wanted);
  assert.equal(result.unavailable, true);
  assert.deepEqual(result.requested, []);
});

test("any other 403 is unreadable and an error, and any other failure is rethrown unchanged", async () => {
  const denied = recorder(Object.assign(new Error("Resource not accessible"), { status: 403 }));
  await assert.rejects(requestReviews(denied.graphql, "PR_1", wanted), (error) => error instanceof ReviewRequestError && error.state === "unreadable");
  const broken = new Error("boom");
  await assert.rejects(requestReviews(recorder(broken).graphql, "PR_1", wanted), (error) => error === broken);
});
