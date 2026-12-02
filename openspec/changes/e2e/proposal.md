## Why

Unit tests prove the parts. The product is only proven when the init flow, the leases, the locks, the reviewer loop and secret masking work together through the real launcher, the fake gh and the sandbox environment, and when the real clients and the real GitHub API are exercised by hand in the sandbox repository.

## What Changes

- Adds the capability `testing/e2e`: the offline scenarios that run in `npm run check`, the live scenarios in the sandbox repository, and the client proofs, which refuse to run under a client.
- Adds the runner `e2e/run.mjs` and the scenario files.

## Impact

- Wave 4 (slice E). Needs the init, config, naming, worktree, request, authority, status, drift, doctor, skill and secret-control changes, and the two test-support changes `test-harness` and `mutation-fake-model`.
- The scenarios of `contribute-fix-back` live in their own folder, `e2e/contribute`, and belong to that change. `npm run e2e` runs them together with the 15 scenarios, and the runner refuses when that folder is missing or holds no scenario.
