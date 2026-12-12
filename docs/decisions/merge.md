# Decisions: merge

## GitHub provider, batch C

- **D022** `active` E13: init question (squash + Conventional PR title, rebase + every commit conventional, or merge commits); release-please optional.

## GitHub provider, batch D

- **D029** `history` (superseded by D050) E18: owner leans to git-town if it is best; research gh-stack vs git-town vs Graphite vs others for long-run effectiveness and fewest problems (StackingTools).

## Stacked PRs (local://stacking-tools.md)

- **D050** `deferred` Only our own thin `rdm stack` layer (plain git restack inside the leased worktree, rdm creates PRs, forge-native registration: `gh stack link` on GitHub, auto-detected on GitLab). Never offer unstable external engines (no git-spice/git-town/Graphite options).
  - **v2.1 (§17):** stack writes (opt-in, after the live write proof; Calmer's own thin layer and the native atomic merge path only; a rebased stack is pushed by Calmer's own command after a preview, never by an agent's `git push --force`)
- **D052** `deferred` Merge: native atomic path only. Init question whether rdm prepares only or prepares and merges; options include "ask every time". Explicit per-session user instruction overrides.
  - **v2.1 (§17):** stack writes (opt-in, after the live write proof; Calmer's own thin layer and the native atomic merge path only; a rebased stack is pushed by Calmer's own command after a preview, never by an agent's `git push --force`)
- **D053** `active` External binaries: none. Stack registration via REST `/stacks`, merge via REST `merge-async`; no gh-stack dependency (owner confirmed).

## Plan review outcomes (local://v2-review-consolidated.md) — owner answers

- **D087** `active` TradingTune `dependabot-green` null-rollup risk: fixed only in v2 (automatic paths require at least one successful required check; doctor errors on automatic authority with no required check).

## Init copy review (local://init-copy.md) — owner answers

- **D160** `active` Dependency-bot automerge waiting period: 14 days.

## Gate 1 (security review of the plan, rev 29) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-{locks,secrets,outbound,supply,security-scan-report}.md)

- **D447** `active` Outside PRs:
  - A PR whose head repo is not `ctxr-dev/calmer` is merged by the owner only.
  - Its code never runs on the host. Checks run only from `git archive` in the pinned matrix container with `--network none` and no host mounts.
  - `core.hooksPath` is an absolute path to the base-tip copy, and `bootstrap:check` refuses a relative one.
  - `merge` takes the changed paths from `git diff --name-only -z <base>...<sha>`, never from `gh … files`; test: 101 files with lock code last.
  - `ownerMerge` widens to cover the catalogs, the three plugin manifests, the root `package.json`, `.github/workflows/**`, the merge and guard providers, `commands/merge.mjs`, the operation classifier, the Codex rules writer and `assets/codex/**`, `core/{config,registry}/**`, `assets/profiles/**`, and the outbound-text controls; the completeness test covers them.

## Untrusted forge titles (2026-12-02)

- **D744** `active` Untrusted forge titles in Calmer's own lines: a pull request, issue or hit title appears only inside the untrusted block, never in a line Calmer writes itself. The pull request title, work item and contribute hit-title requirements cite this row.

## Review round 2 (outcomes-attention and change-host)

- **D980** `active` `calmer merge` asks attention before it merges (R2-OU-3, review round 2). The command builds the inputs of `pr watch` and refuses with exit 3 under every authority, `scoped` included, when the verdict is not `ready`. `judgeMerge` keeps the facts of the host (head, required checks, host decision, merge state), and attention answers for the outcomes of the configured reviewers: an open top-severity thread of a gate, a configured human's changes requested while the host decision is none, and a spent round budget.
- **D981** `active` The evidence lines of `calmer merge` carry one `outcomes:` line with every outcome that is not green, written as `<reviewer> <reason or state>`, so an ask shows who blocks the merge. A refusal prints `not ready: <reason>` with the sentence of the approved outcome copy (R2-OU-3).
- **D982** `active` A reviewer map that fails validation stops `calmer merge` with exit 1 and the problems, the same stop as `pr watch`. Judging with an empty reviewer set would hide the reviewers that owe a verdict (R2-OU-3).
- **D983** `active` The update type of a pull request is a key of the neutral snapshot, `update` (`major`, `minor`, `patch` or `unknown`). The GitHub provider sets it through `updateOf` of the scope facts, the one parser of the type. The `scoped` outcome reads `snapshot.update`, no `policy.scoped` exists, and `core/` never imports `providers/` (R2-OU-4, review round 2).
- **D984** `active` The snapshot query reads the title and the message of the head commit (`commits(last: 1)`). The provider takes the message of the commit whose oid is the head first and the title second, in the order `updateOf` reads them. The raw title and message are not keys of the neutral snapshot, only the derived `update` (R2-OU-4).

## The scoped wait counts from a push that GitHub recorded (review round 2, rows R2-RQ-1 and R2-RQ-3, 2026-12-07)

- **D930** `active` The scoped wait of 14 days (D160) counts from a push record that GitHub made for the head commit: the newest force-push event whose after-commit is the head, or the newest check suite whose push ends at the head. The committed, authored and pushed dates of the commit and the creation date of the pull request never count, because the author of a commit sets the first three and a pull request can be created long after the push. A later record can only lengthen the wait. Pull request `fix/change-host-r2-push-time`; mutants M1240 to M1244.
- **D931** `active` With no push record the wait is not met, in the guard and in the watch: the scope facts say `waitMet: false`, and the snapshot gives `holds: false` and `waiting: true` with the reason `scoped_wait`. Both read one function, `recordedPush`, so they cannot disagree. A repository with no check runs has no record, so a scoped merge never becomes ready there and the owner merges. Pull requests `fix/reviewers-watch-r2-push-time` and `fix/outcomes-attention-r2-recorded-push`; mutants M1245 to M1248.
- **D932** `active` The bot-review clock of the watch keeps `headPushedAt` with its first-seen fallback (the first time the process saw the head), because a late bot review is judged from when Calmer began to wait. The scoped wait does not read it: it reads `review.pushRecordedAt`, which is `null` when GitHub holds no record, so the first-seen time never satisfies the scoped wait.
- **D933** `active` Stated limit of D930 to D932: the wait measures how long the head commit has been on GitHub, as far as a push record shows, and not how old the release is upstream. A repository with no checks never satisfies it. A push that starts no new check suite leaves the earlier record in force, so a commit that GitHub already held counts from that earlier push. Not verified live: whether GitHub starts a new check suite when a commit it already holds is pushed to another branch. The server side (a token with no merge right and the rulesets) stays the real barrier, as in ADR 0001, and the README states the limit in "The honest limit".

## A merged or closed pull request is an end (review round 3, row R3-OU low 1)

- **D1039** `active` `calmer merge` reads a pull request whose snapshot queue state is `merged` or `closed` as ended, before it reads any queue entry. A merged one prints "the pull request is already merged" and exits 0. A closed one prints "calmer: the pull request was closed without a merge" and exits 1. Neither makes a merge call. This is the same order as the watch of D970, where `merged` and `closed` come ahead of a queue entry. Pull request `fix/change-host-r3` (#814).
