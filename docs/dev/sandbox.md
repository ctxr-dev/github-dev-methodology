# The sandbox repository

`ctxr-dev/calmer-e2e-sandbox` is a permanent private repository on GitHub. Its only purpose is to give the live tests a real server to talk to, so that no test ever touches a real project.

## What tests may do there

The live end-to-end tests run only in this repository. In it they may create and change issues, comments, branches, pull requests and labels, run a plan sync and read the fields back, and run the review loop. They may not change who can see the repository, rename it or delete it. Every other test runs offline against a fake `gh`.

## The live-guard

Every live call goes through the live-guard in `tests/helpers/live-guard.mjs`. The guard stops a call that reaches a repository other than the sandbox, and it lets through only the call shapes that it lists. If a test needs a new shape, add the shape to the list of the guard in the same pull request and say why.

If the guard cannot tell where a call goes, it stops the call. A test that is stopped by the guard has found a bug in the test, not in the guard.

## Reset

A test run leaves things behind. Reset the sandbox before a run that needs a clean start:

1. Close every open issue and pull request.
2. Delete every branch except the default branch.
3. Delete the labels that tests created, and keep the labels that the repository started with.

Never delete or rename the repository. Never use a reset on any other repository.
