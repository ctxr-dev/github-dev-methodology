import assert from "node:assert/strict";
import { test } from "node:test";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";
import { checkGitPatterns, commandFormsOf, gitPatterns, npmFormsOf } from "../../plugins/calmer/skills/calmer/scripts/core/authority/patterns-git.mjs";
import { checkPatterns } from "../../plugins/calmer/skills/calmer/scripts/core/authority/gh-operations.mjs";
import { SCOPE_WAIT_MS } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-facts.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { PERMISSIONS, STUB_PATTERNS, contextOf, decisionOf, findingsOf, ports, withPermissions } from "./lib/decide-kit.mjs";

const OWN = { kind: "pull-request", headBranch: "feat/x", headRepo: "o/r", baseRepo: "o/r", author: "me", viewer: "me", defaultBranch: "main", headSha: "abc1234def5678", update: null, waitMet: false, checksSucceeded: 1, reviews: [] };
const BOT = { ...OWN, headBranch: "bump/x", author: "dependabot[bot]", update: "patch", waitMet: true, checksSucceeded: 2, reviews: [{ login: "alice", state: "APPROVED" }] };
const OWN_REMOTE = "https://github.com/o/r.git";
const gitFacts = (extra = {}) => () => ({ branch: "feat/x", detached: false, defaultBranch: "main", leased: true, remoteReading: () => ({ origin: OWN_REMOTE, push: [OWN_REMOTE] }), ...extra });
const decide = async (text, context = contextOf()) => decisionOf(await findingsOf(rows, text, context));
const keys = (value) => withPermissions(value);
const only = (key, value) => ({ [key]: value });
const HARD = ["git", "reset", "--hard"].join(" ");

test("the data rows carry a pair, a positive and a near miss, and the stub patterns are well formed", () => {
  assert.deepEqual(checkGitPatterns(gitPatterns()), []);
  assert.deepEqual(checkPatterns(STUB_PATTERNS), []);
});

test("every positive of a form is matched by that form and no near miss is matched by any lock form", () => {
  const markers = ["openspec/pin.json"];
  const segments = (words) => unwrap(words.join(" "), ports).units.flatMap((unit) => unit.call?.segments ?? []);
  const classify = (words) => segments(words).flatMap((segment) => [...npmFormsOf(segment, markers), ...segment.commands.flatMap((command) => commandFormsOf(command))]).map((form) => form.id);
  for (const form of gitPatterns().forms) {
    for (const positive of form.positives) assert.ok(classify(positive).includes(form.id), `${form.id}: ${positive.join(" ")}`);
    for (const miss of form.nearMisses) assert.deepEqual(classify(miss).filter((id) => id === form.id), [], `${form.id}: ${miss.join(" ")}`);
  }
});

test("every commit-creating form is the commit row, in any placement, and the exceptions pass", async () => {
  for (const text of ["git commit -m x", "git -C ../x commit -m x", "git --no-pager commit -m x", "git commit-tree abc1234", "git cherry-pick abc1234", "git am p.patch", "git revert HEAD", `${HARD} HEAD~1`, "git clean -fd", "git merge feature", "git pull", "git pull --rebase", "git merge --no-ff feature", "git merge --ff x"]) {
    assert.equal(await decide(text), "ask", text);
    assert.equal(await decide(text, contextOf({ permissions: only("commit", "never") })), "deny", text);
  }
  for (const text of ["git merge --ff-only x", "git merge --abort", "git pull --no-commit", "git pull --ff-only", "git merge --ff-o x", "git status", "git log", "git reset --soft HEAD~1", "git clean -n"]) assert.equal(await decide(text), "allow", text);
});

test("scoped commit holds on a non-default branch of the leased worktree and asks elsewhere", async () => {
  const context = (facts) => contextOf({ permissions: only("commit", "scoped"), gitFacts: facts });
  assert.equal(await decide("git commit -m x", context(gitFacts())), "allow");
  assert.equal(await decide("git commit -m x", context(gitFacts({ branch: "main" }))), "ask");
  assert.equal(await decide("git commit -m x", context(gitFacts({ leased: false }))), "ask");
  assert.equal(await decide("git commit -m x", context(() => null)), "ask");
  assert.equal(await decide("git commit -m x", context(() => { throw new Error("no git"); })), "ask");
  assert.equal(await decide("git commit -m x", contextOf({ permissions: only("commit", "scoped") })), "ask");
  assert.equal(await decide("git commit -m x", { ...context(gitFacts()), client: "codex" }), "allow");
});

test("a git facts call happens only after a match and receives the -C directories", async () => {
  const calls = [];
  const context = contextOf({ permissions: only("commit", "scoped"), gitFacts: (dirs) => { calls.push(dirs); return gitFacts()(); } });
  await decide("git status", context);
  await decide("ls -la", context);
  assert.deepEqual(calls, []);
  await decide("git -C ../x commit -m y", context);
  assert.deepEqual(calls, [["../x"]]);
});

test("a push is judged by its target and a push that cannot be judged asks whatever scoped says", async () => {
  const scoped = (extra = {}) => contextOf({ permissions: only("push", "scoped"), gitFacts: gitFacts(extra) });
  for (const text of ["git push origin feat/x", "git push origin HEAD", "git push origin HEAD:feat/x", "git push origin feat/x:feat/x", "git push origin refs/heads/feat/x", "git push --force-with-lease=x origin feat/x"]) assert.equal(await decide(text, scoped()), "allow", text);
  for (const text of ["git push", "git push origin", "git push --all", "git push --all origin", "git push --mirror origin", "git push origin main", "git push origin HEAD:main", "git push origin :main", "git push origin feat/x main", "git push origin --tags", "git push origin refs/tags/v1", "git push origin feat/y", "git push origin HEAD:feat/y", "git push origin feat/x:feat/y", "git push origin refs/heads/feat/y", "git push --delete origin feat/x", "git push origin :feat/x"]) assert.equal(await decide(text, scoped()), "ask", text);
  assert.equal(await decide("git push origin HEAD", scoped({ detached: true, branch: null })), "ask");
  assert.equal(await decide("git push origin HEAD", scoped({ branch: "main" })), "ask");
  assert.equal(await decide("git push origin feat/x", scoped({ defaultBranch: null })), "ask");
  assert.equal(await decide("git push origin feat/x", contextOf({ permissions: only("push", "scoped") })), "ask");
  for (const text of ["git push origin feat/x", "git update-ref refs/heads/x abc1234", "git push --delete origin old", "git push origin :old"]) assert.equal(await decide(text, contextOf({ permissions: only("push", "never") })), "deny", text);
});

test("the alias @ names the checked-out branch like HEAD, so a push of @ from the default branch asks", async () => {
  const scoped = (extra = {}) => contextOf({ permissions: only("push", "scoped"), gitFacts: gitFacts(extra) });
  for (const text of ["git push origin @", "git push origin @:feat/x", "git push -u origin @", "git push --dry-run origin @"]) assert.equal(await decide(text, scoped()), "allow", text);
  for (const text of ["git push origin @", "git push origin @:", "git push -u origin @", "git push origin feat/x @"]) assert.equal(await decide(text, scoped({ branch: "main" })), "ask", text);
  for (const text of ["git push origin @", "git push origin @:"]) assert.equal(await decide(text, scoped({ detached: true, branch: null })), "ask", text);
  for (const text of ["git push origin @:main", "git push origin @:refs/heads/main"]) assert.equal(await decide(text, scoped()), "ask", text);
  assert.equal(await decide("git push origin @", contextOf({ permissions: only("push", "never") })), "deny");
});

test("a pattern refspec can reach the default branch, so a scoped push of one asks", async () => {
  const scoped = (extra = {}) => contextOf({ permissions: only("push", "scoped"), gitFacts: gitFacts(extra) });
  for (const text of ["git push origin 'refs/heads/*:refs/heads/*'", "git push origin 'feat/*'", "git push origin 'refs/heads/feat/*:refs/heads/feat/*'", "git push origin HEAD:'refs/heads/*'", "git push origin 'refs/heads/*:refs/remotes/o/*'"]) assert.equal(await decide(text, scoped()), "ask", text);
  for (const text of ["git push origin refs/heads/feat/x:refs/heads/feat/x", "git push origin 'feat/x'", "git push origin HEAD:refs/heads/feat/x"]) assert.equal(await decide(text, scoped()), "allow", text);
  assert.equal(await decide("git push origin 'refs/heads/*:refs/heads/*'", contextOf({ permissions: only("push", "never") })), "deny");
  const unset = contextOf({ setUp: false, permissions: only("push", "never"), gitFacts: gitFacts() });
  for (const text of ["git push origin 'refs/heads/*:refs/heads/*'", "git push origin 'feat/*'"]) assert.equal(await decide(text, unset), "deny", text);
});

test("a short ref name that git completes to a branch can be the default branch, so a scoped push of one asks", async () => {
  const scoped = (extra = {}) => contextOf({ permissions: only("push", "scoped"), gitFacts: gitFacts(extra) });
  for (const text of ["git push origin HEAD:heads/main", "git push origin feat/x:heads/main", "git push origin +HEAD:heads/main", "git push origin heads/main", "git push origin HEAD:heads/feat/y", "git push origin heads/feat/y"]) assert.equal(await decide(text, scoped()), "ask", text);
  for (const text of ["git push origin HEAD:refs/heads/main", "git push origin refs/heads/main"]) assert.equal(await decide(text, scoped()), "ask", text);
  for (const text of ["git push origin HEAD:refs/heads/feat/x", "git push origin refs/heads/feat/x"]) assert.equal(await decide(text, scoped()), "allow", text);
  assert.equal(await decide("git push origin HEAD:heads/main", contextOf({ permissions: only("push", "never") })), "deny");
  const unset = contextOf({ setUp: false, permissions: only("push", "never"), gitFacts: gitFacts() });
  for (const text of ["git push origin HEAD:heads/main", "git push origin heads/main"]) assert.equal(await decide(text, unset), "deny", text);
});

test("find -exec runs a push, so a scoped push inside it is judged by its target", async () => {
  const scoped = () => contextOf({ permissions: only("push", "scoped"), gitFacts: gitFacts() });
  for (const text of ["find . -maxdepth 0 -exec git push origin HEAD:feat/x \\;", "find . -execdir git push origin feat/x ';'", "find . -ok git push origin feat/x \\;", "find . -name '*.js' -print"]) assert.equal(await decide(text, scoped()), "allow", text);
  for (const text of ["find . -maxdepth 0 -exec git push origin HEAD:main \\;", "find . -execdir git push origin main \\;", "find . -exec git status \\; -exec git push origin main \\;", "find . -okdir git push origin main \\;"]) assert.equal(await decide(text, scoped()), "ask", text);
  assert.equal(await decide("find . -exec git push origin {} +", scoped()), "deny");
  assert.equal(await decide("find . -maxdepth 0 -exec git push origin HEAD:feat/y \\;", contextOf({ permissions: only("push", "never") })), "deny");
});

test("update-branch is a push step judged with the scope facts of a pull request step", async () => {
  const scoped = (pull) => contextOf({ permissions: only("push", "scoped"), scopeFacts: () => pull });
  assert.equal(await decide("gh pr update-branch 5", scoped(OWN)), "allow");
  assert.equal(await decide("gh pr update-branch 5", scoped({ ...OWN, headRepo: "fork/r" })), "ask");
  assert.equal(await decide("gh pr update-branch 5", contextOf({ permissions: only("push", "never") })), "deny");
  assert.equal(await decide("gh api -X PUT repos/o/r/pulls/5/update-branch", contextOf({ permissions: only("push", "never") })), "deny");
  assert.equal(await decide("gh api graphql -f query='mutation { updatePullRequestBranch(input:{pullRequestId:\"x\"}) { clientMutationId } }'", contextOf({ permissions: only("push", "never") })), "deny");
});

test("a set-up repo with no written value takes the default ask for every lock", async () => {
  for (const text of ["git commit -m x", "git push origin feature", "gh pr merge 5", "gh pr merge 5 --auto", "gh pr close 5"]) {
    assert.equal(await decide(text, contextOf({ permissions: {} })), "ask", text);
    assert.equal(await decide(text, contextOf({ config: undefined })), "ask", text);
  }
});

test("a repo that is not set up gets only the merge, auto-merge, push-to-default and pull request locks of the global file", async () => {
  const global = (permissions, extra = {}) => contextOf({ setUp: false, permissions, gitFacts: gitFacts(), ...extra });
  const never = global(only("merge", "never"));
  assert.equal(await decide("gh pr merge 5", never), "deny");
  assert.equal(await decide("git push origin main", never), "deny");
  assert.equal(await decide("git push origin feature", never), "allow");
  assert.equal(await decide("git commit -m x", never), "allow");
  assert.equal(await decide("gh pr merge 5", global({})), "allow");
  assert.equal(await decide("gh pr merge 5", global(only("merge", "scoped"), { scopeFacts: () => BOT })), "ask");
  assert.equal(await decide("git commit -m x", global(only("commit", "never"))), "allow");
  assert.equal(await decide("git push", global(only("push", "scoped"))), "ask");
  assert.equal(await decide("git push", global(only("push", "never"))), "deny");
  assert.equal(await decide("git push origin feature", global(only("push", "never"))), "allow");
  assert.equal(await decide("git push origin main", global(only("push", "ask"))), "ask");
  assert.equal(await decide("gh pr close 5", global(only("pr", "scoped"), { scopeFacts: () => OWN })), "ask");
  assert.equal(await decide("gh pr close 5", global(only("pr", "never"))), "deny");
});

test("a push to the default branch is also merge class and the stricter answer wins", async () => {
  const context = (permissions) => contextOf({ permissions, gitFacts: gitFacts() });
  assert.equal(await decide("git push origin main", context({ push: "ask", merge: "never" })), "deny");
  assert.equal(await decide("git push origin feature", context({ push: "ask", merge: "never" })), "ask");
  assert.equal(await decide("git push origin main", context({ push: "never", merge: "ask" })), "deny");
  const found = await findingsOf(rows, "git push origin main", context({ push: "ask", merge: "never" }));
  assert.ok(found.some((entry) => entry.rule === "lock-merge" && entry.decision === "deny"));
});

test("the merge row covers gh, the stack extension, the REST and GraphQL forms, calmer merge and the dev script with its marker", async () => {
  const never = contextOf({ setUp: false, permissions: only("merge", "never"), markers: ["openspec/pin.json"] });
  for (const text of ["gh pr merge 5", "gh pr merge 5 --squash", "gh stack merge", "gh api -X PUT repos/o/r/pulls/5/merge", "gh api --method PUT /repos/o/r/pulls/5/merge", "gh api graphql -f query='mutation { mergePullRequest(input:{pullRequestId:\"x\"}) { clientMutationId } }'", "gh api graphql -f query='mutation { mergeBranch(input:{}) { clientMutationId } }'", "gh api graphql -f query='mutation { enqueuePullRequest(input:{}) { clientMutationId } }'", "calmer merge 5", "npm run merge", "npm run merge -- 7", "npm exec -- npm run merge"]) assert.equal(await decide(text, never), "deny", text);
  for (const text of ["npm run merge-ready -- 7", "gh pr view 5", "gh api repos/o/r/pulls/5", "calmer merge-ready", "calmer status"]) assert.equal(await decide(text, never), "allow", text);
  for (const text of ["npm run merge", "npm run merge -- 7", "npm exec -- npm run merge"]) assert.equal(await decide(text, contextOf({ setUp: false, permissions: only("merge", "never") })), "allow", `${text} without the marker`);
  assert.equal(await decide("gh pr merge 5 --auto", never), "allow");
  assert.equal(await decide("gh pr merge 5 --auto", contextOf({ setUp: false, permissions: only("auto_merge", "never") })), "deny");
  assert.equal(await decide("gh pr merge 5", contextOf({ setUp: false, permissions: only("auto_merge", "never") })), "allow");
  assert.equal(await decide("gh api graphql -f query='mutation { enablePullRequestAutoMerge(input:{}) { clientMutationId } }'", contextOf({ setUp: false, permissions: only("auto_merge", "never") })), "deny");
});

test("scoped merge allows only a bot patch update after its wait on one command per judged sha, and any failed read asks", async () => {
  const merge = (pull, text = "gh pr merge 5 --match-head-commit abc1234def5678", extra = {}) => decide(text, contextOf({ permissions: only("merge", "scoped"), scopeFacts: () => pull, ...extra }));
  assert.equal(await merge(BOT), "allow");
  assert.equal(await merge(BOT, "calmer merge 5"), "allow");
  assert.equal(await merge(BOT, "gh pr merge 5"), "ask");
  assert.equal(await merge(BOT, "gh pr merge 5 --match-head-commit ffff"), "ask");
  assert.equal(await merge(BOT, "gh api -X PUT repos/o/r/pulls/5/merge"), "ask");
  assert.equal(await merge(OWN), "ask");
  assert.equal(await merge({ ...BOT, update: "major" }), "ask");
  assert.equal(await merge({ ...BOT, waitMet: false }), "ask");
  assert.equal(await merge({ ...BOT, checksSucceeded: 0 }), "ask");
  assert.equal(await merge(null), "ask");
  assert.equal(await decide("gh pr merge 5 --match-head-commit abc1234def5678", contextOf({ permissions: only("merge", "scoped"), scopeFacts: () => { throw new Error("timeout"); } })), "ask");
  assert.equal(await decide("gh pr merge 5 --match-head-commit abc1234def5678", contextOf({ permissions: only("merge", "scoped") })), "ask");
  assert.equal(await merge(BOT, "gh pr merge 5 --match-head-commit abc1234def5678", { client: "codex" }), "allow");
  const found = await findingsOf(rows, "gh pr merge 5 --match-head-commit abc1234def5678", contextOf({ permissions: only("merge", "scoped"), scopeFacts: () => BOT }));
  assert.match(found[0].reason, /head abc1234/);
  assert.match(found[0].reason, /alice APPROVED/);
});

test("the merge target comes from the command: -R, GH_REPO and a pull request URL", async () => {
  const seen = [];
  const context = contextOf({ permissions: only("merge", "scoped"), scopeFacts: (target) => { seen.push(target); return BOT; } });
  await decide("gh -R a/b pr merge 5", context);
  await decide("GH_REPO=a/b gh pr merge 5", context);
  await decide("gh pr merge https://github.com/c/d/pull/9", context);
  await decide("gh pr merge 6", context);
  const bounded = (target) => ({ ...target, maxWaitMs: SCOPE_WAIT_MS });
  assert.deepEqual(seen, [bounded({ repo: "a/b", number: 5, selector: null }), bounded({ repo: "a/b", number: 5, selector: null }), bounded({ repo: "c/d", number: 9, selector: null }), bounded({ repo: null, number: 6, selector: null })]);
});

test("the scope facts call carries a wait of at most the scope ceiling, and a provider that never answers or answers late is an ask", async () => {
  const seen = [];
  const read = (extra) => contextOf({ permissions: only("merge", "scoped"), scopeFacts: (target) => { seen.push(target.maxWaitMs); return BOT; }, ...extra });
  const text = "gh pr merge 5 --match-head-commit abc1234def5678";
  await decide(text, read({}));
  await decide(text, read({ maxWaitMs: 2500 }));
  await decide(text, read({ maxWaitMs: 60000 }));
  assert.deepEqual(seen, [SCOPE_WAIT_MS, 2500, SCOPE_WAIT_MS]);
  assert.equal(SCOPE_WAIT_MS, 30_000);
  assert.equal(await decide(text, contextOf({ permissions: only("merge", "scoped"), maxWaitMs: 20, scopeFacts: () => new Promise(() => {}) })), "ask");
  let answerLate = () => {};
  const late = new Promise((resolve) => {
    answerLate = () => resolve(BOT);
  });
  assert.equal(await decide(text, contextOf({ permissions: only("merge", "scoped"), maxWaitMs: 20, scopeFacts: () => late })), "ask");
  answerLate();
  assert.equal(await decide(text, contextOf({ permissions: only("merge", "scoped"), maxWaitMs: 20, scopeFacts: () => late })), "allow");
});

test("the pull request row covers every write step and passes reads", async () => {
  for (const text of ["gh pr create --title x", "gh pr ready 5", "gh pr ready 5 --undo", "gh pr comment 5 -b hi", "gh pr review 5 --comment -b hi", "gh pr review 5 --request-changes -b no", "gh pr edit 5 --title x", "gh pr close 5", "gh pr reopen 5", "gh pr lock 5", "gh pr unlock 5", "gh run rerun 77", "calmer pr request-reviews 5", "gh api -X PATCH repos/o/r/pulls/5 -f state=closed", "gh api graphql -f query='mutation { closePullRequest(input:{}) { clientMutationId } }'"]) {
    assert.equal(await decide(text), "ask", text);
    assert.equal(await decide(text, contextOf({ permissions: only("pr", "never") })), "deny", text);
  }
  for (const text of ["gh pr checks 5", "gh pr diff 5", "gh pr view 5", "gh pr list", "gh pr review 5", "calmer pr request-reviews 5 --dry-run", "calmer pr status 5"]) assert.equal(await decide(text), "allow", text);
});

test("the message of a pull request step names the step", async () => {
  const found = await findingsOf(rows, "gh pr close 5");
  assert.equal(found[0].rule, "lock-pr-close");
  assert.match(found[0].reason, /Close a pull request\?/);
  const codex = await findingsOf(rows, "gh pr ready 5", contextOf({ client: "codex" }));
  assert.match(codex[0].reason, /Calmer: mark a pull request ready or back to draft needs your yes\. Codex cannot show a question here\. Run the same command yourself in a terminal/);
});

test("scoped pull request steps stay on the leased branch, in the base repository, by the authenticated login", async () => {
  const step = (pull, text = "gh pr edit 5 --title x") => decide(text, contextOf({ permissions: only("pr", "scoped"), scopeFacts: () => pull }));
  assert.equal(await step(OWN), "allow");
  assert.equal(await step({ ...OWN, headRepo: "fork/r" }), "ask");
  assert.equal(await step({ ...OWN, author: "other" }), "ask");
  assert.equal(await step({ ...OWN, headRepo: null, baseRepo: null }), "ask");
  assert.equal(await step({ ...OWN, author: null, viewer: null }), "ask");
  assert.equal(await step({ ...OWN, headBranch: "feat/other" }), "ask");
  assert.equal(await step(null), "ask");
  assert.equal(await decide("gh pr edit 5 --title x", contextOf({ permissions: only("pr", "scoped"), scopeFacts: () => OWN, lease: null })), "ask");
});

test("a gh issue number is read only when a pull request lock applies and an unreadable number counts as a pull request", async () => {
  let reads = 0;
  const context = (facts, extra = {}) => contextOf({ scopeFacts: () => { reads += 1; return facts; }, ...extra });
  assert.equal(await decide("gh issue close 5", context({ ...OWN, kind: "pull-request" })), "ask");
  assert.equal(await decide("gh issue close 6", context({ kind: "issue" })), "allow");
  assert.equal(await decide("gh issue close 7", context(null)), "ask");
  assert.equal(await decide("gh issue close 7", contextOf({ permissions: PERMISSIONS, scopeFacts: () => { throw new Error("timeout"); } })), "ask");
  assert.equal(await decide("gh issue view 5", context({ kind: "issue" })), "allow");
  assert.equal(reads, 3);
  reads = 0;
  assert.equal(await decide("gh issue close 5", context({ kind: "issue" }, { setUp: false, permissions: {} })), "allow");
  assert.equal(reads, 0);
});

test("an unreadable word is a deny for push, commit and review, the configured lock for merge, and the reason names no part of the call", async () => {
  for (const text of ["git push -$@f origin feature", "git push origin feat*", "git commit $FILES", "gh pr review 5 --comment $B"]) {
    const found = await findingsOf(rows, text);
    assert.equal(decisionOf(found), "deny", text);
    assert.ok(found.every((entry) => !entry.reason.includes("feat*") && !entry.reason.includes("$FILES")));
  }
  assert.equal(await decide("gh pr me$@rge 5"), "ask");
  assert.equal(await decide("gh pr me$@rge 5", contextOf({ permissions: only("merge", "never") })), "deny");
  assert.equal(await decide("git status $HOME"), "allow");
  assert.equal(await decide("git log --format=%h"), "allow");
  assert.equal(await decide("git push origin feat*", contextOf({ setUp: false, permissions: {} })), "allow");
});

test("a renamed copy keeps the decision of its row and plain tokens pass", async () => {
  const never = contextOf({ permissions: keys("never") });
  for (const text of ["./g push origin main", "/tmp/g commit -m x", "./gh pr merge 5"]) assert.equal(await decide(text, never), "deny", text);
  for (const text of ["./make test", "echo hi"]) assert.equal(await decide(text, never), "allow", text);
  assert.equal(await decide("./make test", contextOf()), "allow");
  assert.equal(await decide("./g commit -m x", contextOf()), "ask");
});
