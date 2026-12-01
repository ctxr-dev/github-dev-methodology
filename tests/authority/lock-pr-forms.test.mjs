import assert from "node:assert/strict";
import { test } from "node:test";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, decisionOf, findingsOf, withPermissions } from "./lib/decide-kit.mjs";

const production = (extra = {}) => contextOf({ patterns: guardPatterns(), ...extra });
const gitFacts = (extra = {}) => () => ({ branch: "feat/x", detached: false, defaultBranch: "main", leased: true, ...extra });
const first = async (text, context) => (await findingsOf(rows, text, context))[0];
const decide = async (text, context) => decisionOf(await findingsOf(rows, text, context));
const only = (key, value) => ({ ...withPermissions("ask"), [key]: value });

const CLOSING = [
  "gh api -X PATCH repos/o/r/pulls/5 -f state=closed",
  "gh api -X PATCH repos/o/r/pulls/5 -F state=closed",
  "gh api -X PATCH repos/o/r/pulls/5 --field state=closed",
  "gh api -X PATCH repos/o/r/pulls/5 --raw-field state=closed",
  "gh api --method PATCH repos/o/r/pulls/5 -f title=x -f state=closed",
  "gh api -X PATCH repos/o/r/pulls/5 -f state=CLOSED",
];

const EDITING = [
  "gh api -X PATCH repos/o/r/pulls/5 -f state=open",
  "gh api -X PATCH repos/o/r/pulls/5 -f title=closed",
  "gh api -X PATCH repos/o/r/pulls/5 -f title=x",
  "gh api -X PATCH repos/o/r/pulls/5 --input body.json",
];

test("a REST patch that sets the state to closed is the close step", async () => {
  for (const text of CLOSING) {
    const found = await first(text, production());
    assert.equal(found.rule, "lock-pr-close", text);
    assert.match(found.reason, /Close a pull request\?/, text);
    const never = await first(text, production({ permissions: only("pr", "never") }));
    assert.equal(never.rule, "lock-pr-close", text);
    assert.equal(never.decision, "deny", text);
  }
});

test("a REST patch that does not close the pull request stays the edit step", async () => {
  for (const text of EDITING) {
    const found = await first(text, production());
    assert.equal(found.rule, "lock-pr-edit", text);
  }
});

test("a scoped REST close is judged like gh pr close", async () => {
  const OWN = { kind: "pull-request", headBranch: "feat/x", headRepo: "o/r", baseRepo: "o/r", author: "me", viewer: "me", defaultBranch: "main", headSha: "abc1234def5678", update: null, waitMet: false, checksSucceeded: 1, reviews: [] };
  const context = (pull) => production({ permissions: only("pr", "scoped"), scopeFacts: () => pull });
  const found = await first("gh api -X PATCH repos/o/r/pulls/5 -f state=closed", context(OWN));
  assert.equal(found.rule, "lock-pr-close");
  assert.equal(found.decision, "allow");
  assert.equal((await first("gh api -X PATCH repos/o/r/pulls/5 -f state=closed", context({ ...OWN, headRepo: "fork/r" }))).decision, "ask");
});

const scoped = (facts = gitFacts(), extra = {}) => contextOf({ permissions: only("pr", "scoped"), gitFacts: facts, ...extra });

test("scoped pr allows a pull request whose head is the leased current branch, and it does not exist yet", async () => {
  for (const text of ["gh pr create -t x -b y", "gh pr create --fill", "gh pr create --title x --body y --base main", "gh pr create -t x -b y --head feat/x", "gh pr create -t x -b y -H feat/x", "gh pr create --draft --fill"]) {
    const found = await first(text, scoped());
    assert.equal(found.decision, "allow", text);
    assert.equal(found.rule, "lock-pr-create", text);
    assert.match(found.reason, /allowed by your Narrow cases setting/, text);
  }
});

test("scoped pr create asks when the head is not the leased current branch", async () => {
  for (const text of ["gh pr create -t x -b y --head other", "gh pr create -t x -b y -H other", "gh pr create -t x -b y --head fork:feat/x", "gh pr create -t x -b y --head main", "gh pr create -t x -b y -R a/b", "gh pr create -t x -b y --repo a/b", "GH_REPO=a/b gh pr create -t x -b y"]) {
    assert.equal(await decide(text, scoped()), "ask", text);
  }
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts({ branch: "main" }))), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts({ branch: "feat/other" }))), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts({ leased: false }))), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts({ detached: true, branch: null }))), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts({ defaultBranch: null }))), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(() => null)), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(() => { throw new Error("no git"); })), "ask");
  assert.equal(await decide("gh pr create -t x -b y", contextOf({ permissions: only("pr", "scoped") })), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts(), { lease: null })), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts(), { lease: { branch: "feat/other" } })), "ask");
  assert.equal(await decide("gh pr create -t x -b y", scoped(gitFacts({ branch: "main", defaultBranch: "main" }), { lease: { branch: "main" } })), "ask");
});

test("pr create keeps ask and never, and the other pull request steps stay scoped to an existing pull request", async () => {
  assert.equal(await decide("gh pr create -t x -b y", contextOf({ permissions: only("pr", "ask"), gitFacts: gitFacts() })), "ask");
  assert.equal(await decide("gh pr create -t x -b y", contextOf({ permissions: only("pr", "never"), gitFacts: gitFacts() })), "deny");
  assert.equal(await decide("gh pr edit 5 --title x", scoped()), "ask");
  assert.equal(await decide("gh pr ready 5", scoped()), "ask");
});

test("a pull request created through the REST route is not the leased-branch create", async () => {
  assert.equal(await decide("gh api -X POST repos/o/r/pulls -f title=x -f head=feat/x -f base=main", production({ permissions: only("pr", "scoped"), gitFacts: gitFacts() })), "ask");
});
