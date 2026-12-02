import assert from "node:assert/strict";
import { test } from "node:test";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask-github.mjs";
import { assertAskFrame, assertHits, assertMisses, hitBy, judge } from "./rows-judge.mjs";

const REPO = { calmerRepo: true };
const mutation = (name) => `gh api graphql -f query='mutation { ${name}(input: {threadId: "x"}) { thread { id } } }'`;
const file = (text) => ({ kind: "file", text });
const readsFiles = (table) => ({ readFile: (path) => table[path] ?? { kind: "unreadable" } });

test("thread-resolve: a raw resolve or unresolve of a review thread asks", () => {
  assertHits(rows, "thread-resolve", "ask", [
    mutation("resolveReviewThread"),
    mutation("unresolveReviewThread"),
    "gh api graphql -F query=@q",
    "gh api graphql --input body.json",
    "sh -c \"gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: 1}) { clientMutationId } }'\"",
    "./gh api graphql -F query=@q",
  ], readsFiles({ q: file("mutation { resolveReviewThread(input: {}) { clientMutationId } }"), "body.json": file('{"query":"mutation { unresolveReviewThread(input: {}) { clientMutationId } }"}') }));
});

test("thread-resolve: a full URL, a GitHub Enterprise URL, a shouted scheme, a fragment and a dot segment name the same query", () => {
  const query = "mutation { resolveReviewThread(input: {threadId: \"x\"}) { thread { id } } }";
  assertHits(rows, "thread-resolve", "ask", ["https://api.github.com/graphql", "HTTPS://API.GITHUB.COM/graphql", "https://ghe.example.com/api/graphql", "graphql#note", "/graphql?x=1", "./graphql", "x/../graphql", "https://ghe.example.com/api/v3/../graphql"].map((endpoint) => `gh api '${endpoint}' -f query='${query}'`));
  assertMisses(rows, "thread-resolve", ["https://api.github.com/graphql", "https://ghe.example.com/api/graphql"].map((endpoint) => `gh api '${endpoint}' -f query='{ viewer { login } }'`));
});

test("thread-resolve: other queries, calmer pr round, other routes and an unreadable query pass", () => {
  assertMisses(rows, "thread-resolve", [
    "gh api graphql -f query='{ viewer { login } }'",
    mutation("resolveReviewThreadX"),
    mutation("addPullRequestReviewThreadReply"),
    "calmer pr round 5",
    "gh pr view 5",
    "gh api repos/o/r/pulls/5/comments",
    "gh api graphql -f query=$QUERY",
    "gh api graphql -F query=@missing",
    "echo resolveReviewThread",
  ]);
});

test("outside-code: a pull request ref in the Calmer repository asks", () => {
  assertHits(rows, "outside-code", "ask", [
    "gh pr checkout 9",
    "gh pr checkout https://github.com/o/r/pull/9",
    "git fetch origin pull/9/head",
    "git fetch origin pull/9/head:pr-9",
    "git fetch origin refs/pull/9/merge",
    "git fetch origin +refs/pull/*/head:refs/remotes/origin/pr/*",
    "git fetch upstream pull/12/merge",
    "git checkout FETCH_HEAD",
    "git checkout FETCH_HEAD~1",
    "git checkout -b review FETCH_HEAD",
    "git switch refs/pull/9/head",
    "git switch --detach FETCH_HEAD",
    "git worktree add ../w FETCH_HEAD",
    "git worktree add ../w refs/pull/9/head",
    "git -C ../x fetch origin pull/9/head",
    "./g fetch origin pull/9/head",
    "sh -c 'gh pr checkout 9'",
  ], REPO);
});

test("outside-code: a git verb outside the known list asks and the reading verbs pass", () => {
  assertHits(rows, "outside-code", "ask", [
    "git apply /tmp/p",
    "git apply x.patch",
    "git read-tree HEAD",
    "git checkout-index -a",
    "git frobnicate x",
    "./g apply x.patch",
    "/tmp/g read-tree HEAD",
    "sh -c 'git apply x'",
    "cat x.patch | git apply",
  ], REPO);
  assertMisses(rows, "outside-code", [
    "git status",
    "git log --oneline",
    "git diff",
    "git show HEAD",
    "git add .",
    "git commit -m x",
    "git push origin feature",
    "git remote -v",
    "git config --get user.name",
    "git worktree list",
    "git stash list",
    "git version",
    "git --version",
    "git",
    "./g status",
    "git unpack-objects",
    "git merge-file a b c",
    "git index-pack x",
    "git am p.mbox",
    "git cherry-pick FETCH_HEAD",
  ], REPO);
});

test("outside-code: the ordinary forms of the same verbs and other programs pass", () => {
  assertMisses(rows, "outside-code", [
    "git fetch origin trunk",
    "git fetch",
    "git checkout trunk",
    "git checkout -b feature",
    "git switch -c feature",
    "git worktree add ../w trunk",
    "git pull",
    "gh pr view 9",
    "gh pr diff 9",
    "gh pr list",
    "make test",
    "./make test",
    "echo hi",
    "npm test",
    "rm -rf /tmp/x",
    "find . -name x",
    "echo git apply x",
  ], REPO);
});

test("outside-code: a repository without the marker is left alone", () => {
  const texts = ["gh pr checkout 9", "git fetch origin pull/9/head", "git checkout FETCH_HEAD", "git apply x.patch", "git frobnicate x"];
  assertMisses(rows, "outside-code", texts);
  assertMisses(rows, "outside-code", texts, { calmerRepo: false });
  assertMisses(rows, "outside-code", texts, { calmerRepo: "yes" });
});

test("outside-code: a git alias is judged after its expansion, not by its own name", () => {
  const aliases = { readGitAliases: () => "alias.co checkout\nalias.ap apply" };
  assert.deepEqual(judge(rows, "git co trunk", REPO, aliases), []);
  assert.equal(judge(rows, "git ap x.patch", REPO, aliases).length, 1);
  assert.equal(judge(rows, "git co FETCH_HEAD", REPO, aliases).length, 1);
  assert.equal(judge(rows, "git nosuchverb x", REPO, aliases).length, 1);
});

test("the ask reasons are the rule id and the slot sentence and hold nothing of the call", () => {
  const marker = "markerbranch7f3a";
  assertAskFrame(hitBy(rows, "thread-resolve", mutation("resolveReviewThread").replace('"x"', `"${marker}"`)), [marker]);
  assertAskFrame(hitBy(rows, "outside-code", "git fetch origin pull/737373/head", REPO), ["737373"]);
  assert.equal(hitBy(rows, "outside-code", "gh pr checkout 9", REPO).reason, "outside-code: outside code runs only through check:outside: run `npm run check:outside -- <pr>`");
  assert.equal(hitBy(rows, "thread-resolve", mutation("resolveReviewThread")).reason, "thread-resolve: The agent wants to mark a review thread as resolved by itself. The review command shows you every reply first and is the normal way. Allow only this one?");
});

test("no row of this module denies and every row id is unique", () => {
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  for (const hit of judge(rows, "gh pr checkout 9", REPO)) assert.equal(hit.decision, "ask");
});
