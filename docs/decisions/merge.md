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
