# Amend the flow spec so the barrier requirement states the default-login limit

## Why

The requirement "The barrier against the agent is on the server" in `process/flow` says that the README states that "the credential guarantee reaches the default `gh` folder, the keychain and the environment, and no further". The owner decided on 2026-12-03 (D746) that the owner keeps an admin login in the default `gh` folder and the keychain, and that the checks warn about it and do not refuse. The change `amend-bootstrap-default-login` and the README already state the limit that way: the default folder and the keychain are only warned about. The flow spec still reads as a guarantee that covers them, so a reader of the spec and a reader of the README get two different promises.

## What changes

- MODIFIED `process/flow`, requirement "The barrier against the agent is on the server": the README states where the guarantee ends (the agent's `gh` folder and the environment are checked; the default `gh` folder and the keychain are only warned about). D746 is added to the decisions line. The narrow agent token and the owner's admin login as a stated limit are two ADDED requirements of this change in the same capability, because a requirement is at most 500 characters (D1087) and an amend change may add beside a MODIFIED requirement (D1093).
- `tests/repo-rules/token-reach.test.mjs` pins the requirement against the README sentence, so the two cannot drift apart again.
- The sibling fix for the release delta `release/sequence` (requirement "The agent's token is narrow and its settings folder is its own") lands in the pull request of the change `release`.

## Out of scope

- The README text, which already states the limit.
- The decision row of this amendment, which is recorded in the pull request of `process-tooling` that holds D871.

## Impact

- `process/flow` and the README promise the same thing about the default `gh` folder and the keychain.
