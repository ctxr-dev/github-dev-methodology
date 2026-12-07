# Decisions: testing

## Stacked PRs (local://stacking-tools.md)

- **D054** `active` Live GitHub proof: private repo `ctxr-dev/rdm-e2e-sandbox`, created for v2 and KEPT permanently for future development and tests; documented in the repo's developer docs (purpose, what tests may do there, how to reset it).

## Plan review outcomes (local://v2-review-consolidated.md) — owner answers

- **D088** `history` (superseded by D472) Sandbox repo live tests use the owner's existing `gh` token behind a wrapper that refuses every repo except `ctxr-dev/rdm-e2e-sandbox`.

## Worktree identity check (experiment 2026-11-24, git 2.56.1, throwaway repo)

- **D150** `active` Test cases are added to the identity and fence suites for each row above.

## PR splitting (local://pr-splitting-report.md) + part 4 — owner answers

- **D152** `active` Proof before release: in the sandbox with a strict limit and a 600-line task, each client's agent splits it into 2+ slices and each passes its VERIFY; with a different splitting rule in AGENTS.md, the agent follows AGENTS.md. The owner suggests evals-baseline (https://meshin.co/spec/evals-baseline/1.0, https://github.com/evals-baseline/evals-baseline). Research whether to adopt it for this proof and for other behaviour-level parts of Calmer (EvalsAdoption).
- **D155** `active` Sandbox: create the private `ctxr-dev/calmer-e2e-sandbox` and use the owner's existing `gh` token. Keep it simple for the owner; the repo-allowlist guard in the test code stays as an internal safety, with no owner setup.

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D180** `active` Evals option A: G1 hard locks, G2 worktree-first, G3 PR splitting with AGENTS.md precedence, G4 verbatim tables, plus G5 (init questions use the InitCopy texts exactly). Scripted Node runs, pure-function graders self-tested in `npm test` at zero tokens, bars fixed before any run, manual runs, records committed under `evals/`. The fake-model server is used for hook and context proofs on Claude and OMP. evals-baseline becomes a non-blocking drift tracker in v2.1, starting from the first accepted run.
- **D181** `active` Eval auth: Claude via a subscription token (`claude setup-token`); Codex upgraded to ≥ 0.156.1. These are owner steps at the very end, together with the domain purchase and the npm token.

## Plan rev 3 review (owner answers 2026-11-24; reports: local://plan3-review-{arch,reliability,simplicity}.md)

- **D200** `active` Evals: G1-G5 ALL block the release.

## Local-only validation (owner 2026-11-26) — SUPERSEDES the CI parts of "Plan rev 8 full review" and every earlier CI decision

- **D280** `active` Evals G1-G5 and the live sandbox tests are local and manual, as already decided.

## Plan rev 18 full review (owner answers 2026-11-28; reports: local://plan18-review-{arch,reliability,simplicity}.md)

- **D363** `active` G1.5 is graded from the existing G1 runs (no new sessions), with a bar of 8 of 10.

## Plan rev 24 full review (owner answers 2026-11-28; reports: local://plan24-review-{arch,reliability,simplicity}.md)

- **D414** `active` Mutant counts in prose come from the §D5 table, never typed.

## Plan rev 25 full review (owner answers 2026-11-28; reports: local://plan25-review-{arch,reliability,simplicity}.md)

- **D419** `active` C81 gains:
  - a CR at the end of a content line (CRLF read as LF);
  - a 4-parent octopus merge;
  - a first hunk that is a pure deletion;
  - content lines that start with `+` or a space.

## Gate 1 (security review of the plan, rev 29) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-{locks,secrets,outbound,supply,security-scan-report}.md)

- **D452** `active` The v1 security_scan findings (working-tree authority config, regex-only guard, target mismatch, null CI rollup, unquoted doctor fix commands, arbitrary file publish, symlink following, leading-dash branch names, ReDoS) are checked against the plan, and each one the v2 design could repeat gets a test.

## Gate 1 fifteenth pass (rev 43) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D562** `active` Supply passed, but with one medium finding (DD1), so pass 15 is not clean. CC1 is closed. Decisions:
  - DD1, accepted:
    - On the host, C94 and M156 check only the lookup's answer: with `HOME=/tmp/h`, node and the launcher return the `os.userInfo().homedir` folder, and no host test reads a sentinel.
    - C94's process legs and the tarball e2e run only in the Linux container legs, where the non-root account and its home belong to the container. On the Mac, every spawned Calmer process is the sandbox copy, and l.491 says so.
  - DD2, accepted: one builder, `tests/helpers/sandbox-copy.mjs` (slice T1), takes the `git archive` export and the blob-id check of `check`, and changes only the lookup in `clients/launcher.sh` and in the node lookup module. A T1 test requires the copy to equal the export, apart from those two sites. The builder joins the owner-merge list.
  - DD3 merges with P15-L4: a red `doctor` line, a README requirement, and matrix legs that run as a named user with an account entry and a home (the `node` user of the official images), checked the same way as `ps`.

## history §R, point 15: Plan rev 11 full review: what this plan reads

- **D634** `plan-reading` 15(a) **No counts in prose.** The tests generate the lock matrix and the secret table from one oracle and print each size; this plan states none, so the 390 and 162 of revision 11 are gone and no number can drift.

## appendix §F3: the readings of this plan

- **D730** `plan-reading` (amended by D746: the second read warns and does not fail) **17(bq) What passes the second token read.** The decision says that `bootstrap:check` repeats the token-class read with `GH_CONFIG_DIR` unset and fails on a classic or login token, or on one that passes the Administration-only call. This plan reads a second read that finds no token at all, because the default settings folder holds no login, as a pass, and a fine-grained token that is refused the call as a pass; `GH_TOKEN` and `GITHUB_TOKEN` are not read apart, because `gh` uses them in both reads.

## Evals: the starter, the G5 drivers, the SessionStart text and vacuity (review round 1)

- **D825** `active` The evals starter skips Codex and OMP before any of their runs. G5 needs scripted answers to the Init questions: Claude gets them from a hook that pre-answers `AskUserQuestion`, Codex has no question tool outside Plan mode and rejects it in `codex exec`, and OMP needs a host loop over `--mode rpc-ui` that answers its `ask` frames. Neither driver exists in v2.0.0, so `npm run evals` prints `skipped <client>:` with the G5 blocker, writes no record for that client and exits 3, and `npm run evals -- --dry` exits 3 on the G5 worlds of those two clients. Limit: until the two drivers exist, a record that meets every bar can exist for Claude only.
- **D826** `active` Every transcript carries `sessionContext`, the text that the SessionStart hook gave the model. It is read from the SessionStart `hook_response` events of a Claude stream and is `null` on Codex and OMP, whose streams carry no hook output. No grader fails a run on it; it lets the owner read a failed bar against what the model was told. This is the evals part of `skill-surfaces` task 2.7, and the pin of the texts stays with `init-harness`.
- **D827** `active` A run is `invalid`, never `met`, when it leaves out a bar or a control of the committed lists or plays fewer runs of one than `evals/BARS.md` requires, so that a missing check is never read as a pass.

## Live sandbox: the standing ruleset, the merge-queue step, the preflight and the limit of scenario 05 (review round 1, wave 3)

- **D816** `active` The state cases C1 to C85 of the lock matrix (plan line 265) are not rows of scenario 05, and this is the stated limit that closes task 1.7 of the `e2e` change. A literal check of the plan text against the generated rows and the tests found 82 cases (the plan has no C42, C78 or C84): 41 are called as a row of the matrix in another world than the state the case names, 6 appear only in other scenarios, 15 only in unit tests and 20 nowhere. Each needs a state that no scenario builds: no global file, no sentinel, a broken launcher with a stub node, a stale preview, pinned branch tips, a slow judgement, a large push. Scenario 05 keeps the generated lock matrix and the hand-written calls of the parts D and E (C86 to C241). A state case is claimed only as a row in a world that holds its state, and the other cases are not proven end to end by scenario 05.
- **D868** `active` The live merge-queue step needs one standing ruleset on the sandbox, `calmer-e2e-merge-queue`, that the owner creates once: a branch ruleset on the default branch, active, with an empty bypass list, a `pull_request` rule with 0 required approvals (the agent has one identity and queues its own pull request), a `non_fast_forward` rule, a `deletion` rule, no required status check (nothing reports a check on a pull request of the sandbox), and a `merge_queue` rule with merge method `SQUASH`, a group size of 2 or more and a wait of 5 minutes or more, so that a lone entry waits at least 5 minutes and the run dequeues it first. The agent token has no Administration permission, so the run never creates or edits a ruleset: a missing standing ruleset fails the run with one check that names the ruleset and `docs/dev/sandbox.md`. The sandbox is public, because GitHub offers rulesets on a private repository only on a paid plan, and a ruleset list that the plan refuses is recorded `unavailable` with the words of the server.
- **D869** `active` The live merge-queue step never merges. It creates the branch `<run id>/queue` at the head of the default branch with one file, opens a run-tagged pull request against the default branch, asks `merge-async` for a squash merge with the sha of the head, reads the entry with the product read (`isInMergeQueue`, `mergeQueueEntry`) once per pause until it shows or the attempt limit is reached, dequeues it with `dequeuePullRequest` and the id of its entry, read from an earlier answer, and fails when the entry does not leave the queue or when the head of the default branch moved. The pull request stays open for the cleanup, which closes every pull request of the run and deletes the queue branch.
- **D870** `active` Before its first scenario `npm run e2e:live` reads the rulesets of the sandbox and the rerun permission of the agent token (F057, C226, mutant M90). The default branch must be guarded by an active ruleset with no bypass that holds a `pull_request`, a `non_fast_forward` and a `deletion` rule and no `required_status_checks` rule, and `rerun-failed-jobs` must be refused to the agent token with HTTP 403: an accepted call, or an answer of not found, shows a token with Actions write. A wrong ruleset fails the entry `the sandbox is as the merge steps need it`, the run exits 1, names the rule and writes nothing, and no scenario runs.
