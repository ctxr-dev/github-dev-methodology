## 1. Mutation runner

- [x] 1.1 Write `tests/mutation/run.mjs`: inject one defect at a time, run the tests, print a table of killed and surviving mutants
- [x] 1.2 Plug `npm run mutate` into the `mutate` step of the local gate
- [x] 1.3 Add the mutant table with a failing test for each defect, counts printed from the table. The table holds one file per family under `tests/mutation/table/`: `core-seams.mjs` has the plan mutants M25, M29, M79, M149 and M157, and `secrets-core.mjs` has M1, M4, M9 and M38, so that secrets-core 3.2 and core-seams 4.6 point here. The runner prints the number of rows and of plan mutants from the table
- [x] 1.4 Add the non-vacuous rule to the runner's tests: a near miss for each positive fixture, hand-written expected rows, a zero-item pass fails
- [ ] 1.5 Add a test for each v1 security finding that v2 could repeat. Open: V1-10 (no write through a symlink) and V1-12 (capped linear scan) have tests from wave 1 in `tests/seams/fs-atomic.test.mjs` and `tests/secrets/core/engine.test.mjs`. The other eleven findings (V1-1 to V1-9, V1-11 and V1-13, cases C142 to C150, C152 and C154) have no target code in the tree yet, so each change that writes that code adds its test and its mutant row
- [x] 1.6 Test that the runner kills a seeded defect
- [ ] 1.7 Add a row for every other plan mutant when its target lands. Open: each later change adds its rows to a file under `tests/mutation/table/`, and the runner needs no change; no other mutant has a target in the tree today

## 2. Fake model

- [x] 2.1 Write the fake-model server for Anthropic messages (Claude and OMP) and OpenAI responses (Codex): `tests/helpers/fake-model/server.mjs`
- [x] 2.2 Test that the fake model answers scripted tool calls: `tests/helpers/fake-model/server.test.mjs` on the wire, and `npm run fake-model:smoke` against the real Claude Code 2.1.145, OMP 19.3.0 and Codex 0.134.0, each of which ran the scripted call and sent its result back
- [ ] 2.3 Add the Claude and OMP launch recipes and the per-client proofs of deny, ask, context and canary. Open: the recipes for the three clients are written and tested in `tests/helpers/fake-model/recipes.mjs`, but the proofs need the hooks and the SessionStart context of `launcher-clients-fence` and the canary stamp of `e2e`, none of which is in the tree; the Codex proof is a hook that fires with the plugin hooks trusted in `/hooks`, with no Codex version floor
- [ ] 2.4 Record what `ask` does under Claude `bypassPermissions` and `-p`, OMP without a UI and Codex `exec`. Open: an `ask` decision comes from the hooks of `launcher-clients-fence`; the measurements of wave 0 are in `tests/fixtures/live/clients/`
- [ ] 2.5 Record every request body and test that a seeded token in a tool result never reaches it on Claude and OMP. Open: the server records every request body and a test searches the record (`tests/helpers/fake-model/server.test.mjs`), but the seeded-token test needs the masking hooks of `launcher-clients-fence`

## 3. Sinks file

- [x] 3.1 Confirm that this change declares no sink kind and has no `assets/sinks/mutation-fake-model.json`: the runner and the fake-model server live under `tests/`, add no file under `plugins/calmer/skills/calmer/scripts/` and map no file kind, so `tests/repo-rules/sinks.test.mjs`, which scans only the plugin scripts, has nothing of this change to check. The file kinds belong to the changes that write plugin files
