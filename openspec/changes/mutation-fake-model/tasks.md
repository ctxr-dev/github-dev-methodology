## 1. Mutation runner

- [ ] 1.1 Write `tests/mutation/run.mjs`: inject one defect at a time, run the tests, print a table of killed and surviving mutants
- [ ] 1.2 Plug `npm run mutate` into the `mutate` step of the local gate
- [ ] 1.3 Add the mutant table with a failing test for each defect, counts printed from the table
- [ ] 1.4 Add the non-vacuous rule to the runner's tests: a near miss for each positive fixture, hand-written expected rows, a zero-item pass fails
- [ ] 1.5 Add a test for each v1 security finding that v2 could repeat
- [ ] 1.6 Test that the runner kills a seeded defect

## 2. Fake model

- [ ] 2.1 Write the fake-model server for Anthropic messages (Claude and OMP) and OpenAI responses (Codex)
- [ ] 2.2 Test that the fake model answers scripted tool calls
- [ ] 2.3 Add the Claude and OMP launch recipes and the per-client proofs of deny, ask, context and canary
- [ ] 2.4 Record what `ask` does under Claude `bypassPermissions` and `-p`, OMP without a UI and Codex `exec`
- [ ] 2.5 Record every request body and test that a seeded token in a tool result never reaches it on Claude and OMP

## 3. Sinks file

- [ ] 3.1 Write the sinks file of the slice under `plugins/calmer/skills/calmer/assets/sinks/`
