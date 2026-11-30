## Why

A green test suite proves little when no test fails once a guard is weakened. The mutation runner injects known defects into the guards and proves that a test kills each one. The real clients also need a stand-in for the model, so that their real hooks can be proven with scripted tool calls, no cost and no network.

## What Changes

- Adds the capability `testing/mutation`: the runner `tests/mutation/run.mjs`, its plug into the `mutate` step of the local gate, the families of defects it covers, the rule that mutant counts are printed and never typed, the rule that no test may be vacuous, and the test of each v1 security finding that v2 could repeat.
- Adds the capability `testing/fake-model`: one small server per API (Anthropic messages, OpenAI responses) and the per-client proofs that use it.

## Impact

- Wave 2 (slice T2). Needs `rename-skeleton`, `core-seams` and `secrets-core`.
- The e2e client proofs and the evals use the fake-model server.
- Does not specify the local gate; `process-tooling` owns it.
