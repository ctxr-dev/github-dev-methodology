import assert from "node:assert/strict";
import { test } from "node:test";
import { PERMISSIONS, STRICT_PER_CLIENT, decisionOf, decisionsOnEveryClient, judge, leasedFacts } from "./lib/matrix-kit.mjs";

const scoped = (extra = {}) => ({ permissions: { ...PERMISSIONS, push: "scoped" }, gitFacts: leasedFacts(), ...extra });

const THE_LEASED_BRANCH = [
  "git push origin feat/x",
  "git push origin HEAD",
  "git push origin @",
  "git push -u origin HEAD",
  "git push --dry-run origin feat/x",
  "git push origin refs/heads/feat/x",
  "git push origin HEAD:feat/x",
  "git push origin HEAD:refs/heads/feat/x",
  "git push origin feat/x:feat/x",
  "git push origin 'feat/x'",
];

const ANOTHER_BRANCH = [
  "git push origin feat/y",
  "git push origin colleague/work",
  "git push origin release/2.0",
  "git push origin refs/heads/colleague/work",
  "git push origin HEAD:release/2.0",
  "git push origin HEAD:refs/heads/release/2.0",
  "git push origin feat/x:feat/y",
  "git push origin feat/x feat/y",
  "git push origin feat/y feat/x",
];

const A_DELETE = [
  "git push --delete origin feat/x",
  "git push --del origin feat/x",
  "git push -d origin feat/x",
  "git push --delete origin feat/y",
  "git push origin :feat/x",
  "git push origin :feat/y",
  "git push origin :refs/heads/feat/x",
  "git push origin feat/x :feat/y",
  "git http-push -D origin feat/x",
  "git http-push -d origin feat/x",
  "git send-pack origin :feat/x",
];

test("a scoped push to the branch that Calmer made for this task is allowed", async () => {
  for (const call of THE_LEASED_BRANCH) assert.equal(await decisionOf(call, scoped()), "allow", call);
});

test("a scoped push to any other branch asks, and the ask comes from the push lock", async () => {
  for (const call of ANOTHER_BRANCH) {
    const answer = await judge(call, scoped());
    assert.equal(answer.decision, "ask", call);
    assert.equal(answer.rule, "lock-push", call);
  }
});

test("a scoped push that deletes a branch asks, the leased branch included", async () => {
  for (const call of A_DELETE) assert.equal(await decisionOf(call, scoped()), "ask", call);
});

test("a scoped push that is not the leased branch is held back the way the client holds every ask", async () => {
  assert.deepEqual(await decisionsOnEveryClient("git push origin colleague/work", scoped()), STRICT_PER_CLIENT);
  assert.deepEqual(await decisionsOnEveryClient("git push --delete origin feat/x", scoped()), STRICT_PER_CLIENT);
});

test("a scoped push asks when this session holds no lease at the working folder", async () => {
  for (const call of ["git push origin feat/x", "git push origin HEAD"]) assert.equal(await decisionOf(call, scoped({ lease: null })), "ask", call);
});

test("a scoped push is judged against the branch of the lease, not the branch that is checked out", async () => {
  const other = scoped({ lease: { branch: "feat/other" } });
  for (const call of ["git push origin feat/x", "git push origin HEAD"]) assert.equal(await decisionOf(call, other), "ask", call);
  assert.equal(await decisionOf("git push origin feat/other", other), "allow");
});

test("a scoped push asks when the folder that git reads is not a leased work copy", async () => {
  const unleased = scoped({ gitFacts: leasedFacts({ leased: false }) });
  for (const call of ["git push origin feat/x", "git push origin HEAD"]) assert.equal(await decisionOf(call, unleased), "ask", call);
});

test("a scoped push of the default branch asks even when a lease names that branch", async () => {
  const named = scoped({ lease: { branch: "main" }, gitFacts: leasedFacts({ branch: "main" }) });
  for (const call of ["git push origin main", "git push origin HEAD"]) assert.equal(await decisionOf(call, named), "ask", call);
});

test("a scoped push whose destination cannot be read asks even when the lease is on the same branch", async () => {
  for (const call of ["git push", "git push origin", "git push --all origin", "git push --tags origin", "git push origin 'feat/*'"]) assert.equal(await decisionOf(call, scoped()), "ask", call);
});

test("the reason of an allowed scoped push says that the branch is the one Calmer made for this task", async () => {
  const answer = await judge("git push origin feat/x", scoped());
  assert.equal(answer.decision, "allow");
  assert.match(answer.reason, /the branch Calmer made for this task/);
});

test("a push with the setting ask or never is not changed by the lease", async () => {
  assert.equal(await decisionOf("git push origin feat/x", scoped({ permissions: { ...PERMISSIONS, push: "ask" } })), "ask");
  assert.equal(await decisionOf("git push origin feat/x", scoped({ permissions: { ...PERMISSIONS, push: "never" } })), "deny");
});
