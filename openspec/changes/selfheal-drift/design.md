## Context

Section 10 of the plan and the decisions D179 and D190 to D194 set this slice. It owns core/drift, assets/contracts, assets/drift-copy, commands/drift.mjs, assets/registry/drift.json and assets/sinks/selfheal-drift.json.

## Scope and table

Only Calmer's own fixed dependencies are probed: `git`, `gh`, the three clients' hook and plugin interfaces, and GitHub REST and GraphQL. About 31 rows, one file per surface because of the 300-line cap. Rows for git, the clients and Calmer are in assets/contracts/<surface>.json; GitHub rows are in the provider's contracts folder and reach the table through `provider.contracts()`. A row is `{id, surface, kind, tier, run|rest|schema|events, expect, lock, client, files, changelog, plain{what, affects}, slow}`. A test checks every row and that every loaded GraphQL document is covered.

## Special rows

- Client floors are `--version` rows with a `lock` field.
- Lock-pattern rows probe `claude plugin --help`, `omp plugin --help` and `codex plugin --help`, and each client's nested-client flags.
- The deny-form row is a `--version` row with no `lock`, using `testedUpTo`; a newer client is a drift group and `doctor` shows "locks untested on <client> <version>".
- `secrets.pattern-data` is the first row of the fifth kind `data`: an in-process check, no spawn; age only warns (60 and 120 days).
- The Codex tool-list row (`codex.tool-list`, kind `events`) compares a list that the caller of `driftCheck` passes as `tools`. No code in Calmer reads the tool list that Codex really runs, and the adapter's `tools` field is Calmer's own hook classification, not that list, so no caller passes one and the row is not checked until a caller does.

## Probes and tiers

- Probes are read-only behind a 16-line allowlist; refused: `gh auth token`, `gh auth status`, every mutation, any hidden `gh` extension stub. GraphQL: one request with `query Ping` plus every shipped document, `operationName: Ping`; introspection for `isDeprecated` and for new mutations that the guard generator would refuse (the near-miss and administration name checks of `guard/classify.mjs`, the same classification check that change-host requires of `calmer drift`; the probe keeps no pattern of its own). Timeout 30 seconds (D749), a ceiling and not a cost: a probe is a read inside a hook, so it takes the 30 second limit of inner reads, below the 40 second deadline of node, the 50 second launcher watchdog and the 60 second client timeout. A slow machine meets it later, and speed is measured by the performance gate; timeout or a missing tool is NOT CHECKED. Cost about 2 of 5,000 points per hour through the scheduler.
- Session tier: at most once per 24 hours, `--version` rows plus two GitHub checks, about 2 seconds. Doctor tier: every row, about 6 seconds. Runtime tier: the hook-payload canary on every hook call; failures classified against 15 verified error texts; only "surface changed" triggers a probe.
- Probes come from `provider.probes()`; the default profile runs no GitHub probe.

## capAuthority and state

`capAuthority` only lowers (`scoped` to `ask`), is lifted only by a passing check, and a missing, unreadable, corrupt or newer cap file with `scoped` configured means capped. `drift.json` is format-versioned, 0600 and atomic; a corrupt file is moved aside by `doctor` only; a newer file is never rewritten (exit 6). A payload missing `cwd` or `tool_input.command` is deny plus a broken lock row.

## Surface

`calmer drift` lists groups (one per tool and version, for example `gh@2.110.0`). `calmer drift report <id>` writes ~/.calmer/drift/<date>-<surface>.md (0600, redacted, tool output cut to 40 lines, labelled as data). The notice is at most 500 characters from assets/drift-copy, once per group, with three options. Lifecycle: open, reported or dismissed, resolved. `drift` has no slash command, Codex skill or generated surface. Filing upstream is `calmer contribute --from-drift <id>`.

## Stated limit

Probes catch about 1 in 5 changes before harm and 1 in 5 after the first failure; about 3 in 5 are invisible. Locks, the hooks' inline fallback check and the evals do the real protecting.

## Mutation ids

The plan appendix has no drift rows. This change numbers its own mutants M201 to M209, one row family per id, in tests/mutation/table/selfheal-drift.mjs; the table runs through tests/mutation/run.mjs like every other table. Round 1 of the release review added M328, the probe ceiling raised to the client timeout.

The table has 86 rows, more than the 45 that the task estimated, because each defect of a rule is its own row. A run of all 86 killed every row; three survivors of the first run were closed with tests, none was dropped as equivalent.
