## 1. Offline scenarios

- [ ] 1.1 Write `e2e/run.mjs` and make `npm run e2e` a step of `check`
- [ ] 1.2 Write the scenarios 1 to 15 of section 13 under `e2e/scenarios`, each running with the fake `gh` and the sandbox environment
- [ ] 1.3 Print the generated lock matrix from the lock scenario
- [ ] 1.4 Run the `branches-only` scenario with the default config and check the footprint

## 2. Live scenarios

- [ ] 2.1 Add the live scenarios of section 13, behind the live-guard
- [ ] 2.2 Record a step that the sandbox plan cannot run as `unavailable` and refresh the fake-gh fixtures from the recordings
- [ ] 2.3 Run the two token reads of `bootstrap:check` before the first call and exit 3 on a failure

## 3. Client proofs

- [ ] 3.1 Add `npm run e2e:clients`: the real clients against the fake-model server, Codex included
- [ ] 3.2 Refuse under a client ancestor: print the line of copy item 71 and the command for the owner's terminal, exit 3
