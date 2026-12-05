# The sandbox repository

`ctxr-dev/calmer-e2e-sandbox` is a permanent public repository on GitHub. Its only purpose is to give the live tests a real server to talk to, so that no test ever touches a real project. It is public because GitHub offers rulesets and the merge queue on a private repository only on a paid plan.

## What tests may do there

The live end-to-end tests run only in this repository. In it they may create and change issues, comments, branches, pull requests and labels, run a plan sync and read the fields back, run the review loop, and put one pull request in the merge queue and take it out again. They may not change who can see the repository, rename it or delete it. Every other test runs offline against a fake `gh`.

## What a live run creates, deletes and closes

`npm run e2e:live` gives every object it makes a run id, like `e2e-20261205143000-a1b2`. Its cleanup acts only on objects that carry that id.

| The run creates | The run ends with |
| --- | --- |
| The first commit, only when the sandbox is empty | The commit stays. A seeded sandbox is left alone. |
| The branches `<run id>/base`, `<run id>/head` and `<run id>/queue`, each with one file | All three branches are deleted. |
| The issues of the plan sync | Every issue is closed as not planned. |
| The pull requests of the review loop, of `merge-async` and of the merge queue | Every pull request is closed. The run merges none of them into the default branch. |
| The label `priority:<run id>` and its archived name | Both labels are deleted. |

The run reads the head of the default branch before and after the merge queue step. If the head moved, the run fails.

## The standing ruleset

The merge queue step needs one ruleset on the sandbox, named `calmer-e2e-merge-queue`. The agent token has no Administration permission, so the owner creates the ruleset once. Open the settings of the sandbox, then Rules, then Rulesets, and make a new branch ruleset:

1. Name it `calmer-e2e-merge-queue`. Set enforcement to Active and leave the bypass list empty.
2. Target the default branch.
3. Turn on Require a pull request before merging, with 0 required approvals. The agent opens and queues the pull request alone.
4. Turn on Block force pushes and Restrict deletions.
5. Turn on Require merge queue. Set the merge method to Squash, the minimum group size to 2 and the wait for the minimum group size to 5 minutes or more. A lone entry then waits at least 5 minutes before the queue merges it, and the run takes it out of the queue long before that.
6. Do not require status checks. Nothing reports a check on a pull request of the sandbox, so a required check would block every merge.

## The checks before a run

Before the first scenario, a live run reads the rulesets of the sandbox and the permission of the agent token. It does this before it writes or merges anything.

- A ruleset for the default branch must exist, be active, have no bypass actor, and hold the pull request, force push and deletion rules and no required status check.
- The standing ruleset must exist and hold a squash merge queue that keeps a lone entry waiting, as described above.
- The agent token must be refused when it asks GitHub to rerun failed jobs. A token that can rerun jobs has more power than the sandbox needs.

If one check fails, the run exits with code 1, names the rule that is wrong and writes nothing to the sandbox. If the standing ruleset is missing, the failure names the owner step above.

## The live-guard

Every live call goes through the live-guard in `tests/helpers/live-guard.mjs`. The guard stops a call that reaches a repository other than the sandbox, and it lets through only the call shapes that it lists. If a test needs a new shape, add the shape to the list of the guard in the same pull request and say why.

If the guard cannot tell where a call goes, it stops the call. A test that is stopped by the guard has found a bug in the test, not in the guard.

## Reset

A test run leaves things behind. Reset the sandbox before a run that needs a clean start:

1. Close every open issue and pull request.
2. Delete every branch except the default branch.
3. Delete the labels that tests created, and keep the labels that the repository started with.

Never delete or rename the repository. Never use a reset on any other repository.
