## Context

Section 13 describes the runner and the server; appendix section D5 holds the mutant table and the fake-model proof. This design keeps the rules; the table itself is data in the runner and the plan states no count of it.

## Mutation runner

`tests/mutation/run.mjs` injects one defect at a time into a guard and runs the tests; a defect that no test fails is a surviving mutant and fails the `mutate` step. The report is a table. Each defect needs its own failing test.

Families of defects the table covers (named in the plan, not complete here): the one-simple-command check removed; a deny-to-allow flip; the footprint differ; the live-guard repo check; the prune ignored-files gate; the lease compare-and-swap; gate clipping; `cap` raising instead of lowering; `union: true` removed; a changed launcher exit-code mapping; a removed watchdog timeout; a corrupt or missing policy treated as inactive; a pin written without the old-value check; prune without the `pruning` epoch; the built-in branch pattern given a `calmer/` prefix; a `refs/calmer/*` refspec added to a push; the preview gate removed; the human-red veto dropped; the sha binding dropped; a posted-text rule removed; the secret-masking mutants of the appendix. Mutant counts in prose come from the table (D414).

**No test may be vacuous.** Every positive guard fixture has a near miss, expected rows are hand-written and never read by the code under test, and a pass that checked zero items fails.

The v1 `security_scan` findings are each checked against the design, and each one that v2 could repeat gets a test (D452).

## Fake-model server

About 50 lines of `node:http` per API: Anthropic messages for Claude and OMP, OpenAI responses for Codex. The client talks to `127.0.0.1:<port>` with a dummy key; the server scripts the tool calls; the real hook decides.

- Claude: `ANTHROPIC_API_KEY=dummy ANTHROPIC_BASE_URL=… CLAUDE_CONFIG_DIR=<tmp> claude -p … --output-format stream-json --verbose --include-hook-events --allowedTools Bash`, plugin through `--plugin-dir`, never `--bare`.
- OMP: `PI_CODING_AGENT_DIR=<tmp>` with a `models.yml` provider, `omp -p --mode json --no-session --model stub/stub-model -e <extension>`.
- Per client it proves: deny and ask reach the model as errors, the SessionStart context length and key lines, and the canary stamp.
- It records what `ask` does under Claude `bypassPermissions` and `-p`, OMP without a UI and Codex `exec` (the wave-0 spike).
- The Codex proof is a hook that fires on Codex with its plugin hooks trusted in `/hooks`, with no Codex version floor. Codex skips a hook that has no trust record until the owner trusts it in `/hooks` (the interactive CLI warns at startup and `codex exec` prints none, D1305), so the proof names a missing trust as its reason; a hook that does not fire on trusted hooks fails the run and gates the release.
- It records every request body. A test asserts that a seeded token in a tool result never reaches it on Claude and OMP (a tier-1 token and a contextual-only one, because node runs on every result). On Codex the record states whether it did; that is the stated limit and never a green.

## Risks

- A mutant table that is not kept in step with the guards leaves a new guard unmutated; the plan's hardening-item ownership check names the owner of each mutant.
