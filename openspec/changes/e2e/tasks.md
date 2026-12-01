## 1. Offline scenarios

- [ ] 1.1 Write `e2e/run.mjs` and make `npm run e2e` a step of `check`. Done: `e2e/run.mjs` runs the scenario files with `node --test`, fails on a missing, repeated, out-of-range or failing scenario and on a folder with no scenario, and its junit report counts each scenario test under the gate (`tests/e2e/run.test.mjs`). Open: the `e2e` npm script and the `check` step wait for scenarios 4 to 15, because the runner fails while a scenario file is missing; owned by e2e.
- [ ] 1.2 Write the scenarios 1 to 15 of section 13 under `e2e/scenarios`, each running with the fake `gh` and the sandbox environment. Done: scenario 1 (init at three layers), 2 (`branches-only`) and 3 (plan sync, validate and a refused claim), each through the real CLI in a throwaway home with the fake `gh` and the shipped launcher copy; scenario 4 (the add race, the handoff and the crash repair of a killed create and a killed prune), 6 (cleanup preview and apply, pins, the foreign table and sweeps) and 7 (the secondary-limit storm), each through the real CLI in a throwaway home. Open: scenario 4 keeps one failing test on a product defect (`calmer status` does not run `worktrees repair` first on a key whose head is `pruning`); scenario 5 prints the generated lock matrix and checks the recorded payload shapes, and the run of every row through the real launcher of each client is not written (its unvalidated harness is on branch `test/e2e-lock-matrix-wip`); scenarios 8 (format skew), 9 (config move after a rename), 10 (naming), 11 (drift), 12 (reviewer scheme A), 13 (reviewer outcomes), 14 (the three cards on each client) and 15 (secret masking); owned by e2e.
- [x] 1.3 Print the generated lock matrix from the lock scenario. Done: `e2e/scenarios/05-lock-matrix.scenario.mjs` prints the sizes of the generated parts and the decision of every action under every value on every client.
- [x] 1.4 Run the `branches-only` scenario with the default config and check the footprint

## 2. Live scenarios

- [ ] 2.1 Add the live scenarios of section 13, behind the live-guard. Open: the `e2e/live` runner and its scenarios are not written, and no live step can run: the sandbox repository `ctxr-dev/calmer-e2e-sandbox` and the agent token do not exist yet; owned by e2e.
- [ ] 2.2 Record a step that the sandbox plan cannot run as `unavailable` and refresh the fake-gh fixtures from the recordings. Open: it needs recordings from the sandbox repository, which does not exist yet; owned by e2e.
- [ ] 2.3 Run the two token reads of `bootstrap:check` before the first call and exit 3 on a failure. Open: it belongs to the `e2e/live` runner, which is not written; owned by e2e.

## 3. Client proofs

- [ ] 3.1 Add `npm run e2e:clients`: the real clients against the fake-model server, Codex included. Open: the `e2e/clients` runner is not written, and the real clients need the owner's login (headless Claude is not logged in on this machine); the fake-model server it needs is in `tests/helpers/fake-model`; owned by e2e.
- [ ] 3.2 Refuse under a client ancestor: print the line of copy item 71 and the command for the owner's terminal, exit 3. Open: the refusal prints the command `npm run e2e:clients`, so it ships with the runner of 3.1; owned by e2e.
