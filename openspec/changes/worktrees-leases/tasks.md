## 1. Identity and leases

- [x] 1.1 Write the identity tests (the six rules and their fixtures), then the code in `core/worktrees`.
- [x] 1.2 Write the lease chain, record validation, quarantine and compare-and-swap in `core/leases`; test 16 processes racing for one key.
- [x] 1.3 Test crash injection at every step of add, release, adopt and prune, asserting the `repair` outcome.

## 2. Commands

- [x] 2.1 Write `work` (claim before git, one branch per key) and `release` (epoch first, only Calmer locks).
- [x] 2.2 Write `adopt` with the silent and asking cases, the measured state and the warning; test a plain `git worktree add` worktree and the legacy v1 folder as fixtures.
- [x] 2.3 Write `worktrees add|list|repair`; write the data file `foreign-roots.json`.
- [x] 2.4 Write the copy list and `.worktreeinclude` handling.

## 3. Cleanup

- [x] 3.1 Write `cleanup [--only worktrees|state]`: the preview, `--apply <preview-id>`, the recompute and the skip rules.
- [x] 3.2 Write the prune order, the pin with its old-value check and the candidate rules; test ignored files, dirty, squash-merged and pinned, foreign worktrees, a changed candidate set, racing `adopt` and `work`, commits after the squash and pin collisions.
- [ ] 3.3 Test that a Calmer-locked worktree survives `git worktree prune` and each client's own cleanup in an isolated config dir; record a client with no runnable entry point as "not run". Open, with the limit stated in D890: the `git worktree prune` survival is tested (`tests/worktrees/collisions.test.mjs`); the three client runs are "not run", never green, because no hermetic test may start a client against a home that holds live sessions (`omp worktree clear --all` removes live worktrees). The run of each client's own cleanup is left to the cleanup scenario of the e2e change, which names sweep survival.

## 4. Slice files

- [x] 4.1 Add the registry rows, the slice sink file, the doctor check (worktree override, client roots, snippets) and the release check, found by file name.
- [x] 4.2 Make evidence, claims and the context pack optional capabilities with a git-only default; `work` prints lease lines only until the pack lands.
- [ ] 4.3 Run the section 7 tests, crash repair included. Open: every listed test runs and passes except one. The client sweep survival is open under 3.3 with the limit of D890. The no-origin folder move with a root-commit match is built (D891): `doctor` stores the first commit beside the layer of a repository with no origin and, in a folder with no settings, offers `calmer config move local/<old> local/<new>` for every other local layer with the same first commit (`tests/worktrees/orphan-layers.test.mjs`); the config-registry change makes `config move` take the `local/<id>` names.
- [x] 4.4 Build the kit from the real seams when the dispatcher context carries no runtime (home from the account sentinel, session from the client's variable, copy list from the config layers) and prove it with a dispatcher test.
- [x] 4.5 Wire own-rules mode into `work` as the naming-engine spec describes: with `naming.branch` in mode `own`, `work` makes the detached locked worktree through `ownWorktree` in the key folder (no key: slug and suffix, plain `calmer` lock, no lease), prints the Work key line, and never inherits a recorded branch. `list`, `release`, `adopt` and `cleanup` read and record the branch the agent made. Core and dispatcher tests prove it.
- [x] 4.6 Add `--brief-file <path>` to `work`: a relative path resolves against the working folder, a missing, non-regular or unreadable file is refused with one line before any lease or worktree exists, and the absolute path goes to `kit.contextPack` as `briefFile` beside `key` and `path`; `tests/worktrees/brief-file.test.mjs` runs the real dispatcher on a throwaway home with a fake pack.
- [x] 4.7 Wire the tracker claim into `work`: with a work-item store and an issue number as key, `work` calls the `claims.claim` capability after the folder checks and before the lease record; a refused claim exits 3 with the blocker named and writes no lease; `claim.mode none`, `branches-only`, an external tracker and non-numeric keys skip it. The worktree runtime derives `claims.claim` from `ctx.workItems`. `tests/worktrees/claim.test.mjs` runs the real dispatcher on the production context and the fake `gh`. Open: `claim.mode` `warn` and `stop` do not yet read an existing assignee (the Q6.3 clash warning), because `claimIssue` in the work-items change does not return one.
- [x] 4.8 Make the blocker rule advisory toward humans in `work`: the worktree runtime passes `actor: "human"` to `claims.claim` when the context detected no client (`ctx.client` is null) and `"agent"` otherwise, so a blocked claim prints the `advisory:` line and `work` goes on; under a client it still exits 3. `tests/worktrees/claim.test.mjs` and `runtime.test.mjs` prove it.
- [x] 4.9 Act on another holder in `work` by `claim.mode`: `warn` claims and prints one warning, `stop` exits 4 before any write and names the holder, `work <key> --confirm` takes the issue after the owner agreed, `none` reads nothing. The runtime forwards `stopIfHeld` to `claims.claim`. `tests/worktrees/claim-holder.test.mjs` runs the real dispatcher on a fake `gh` that serves assignees. Open: the surface hint of `work` in skill-surfaces does not list `--confirm`.
- [x] 4.10 Add `moveRepositoryWork` for `config move`: worktrees under the old folder move with `git worktree move -f -f` only for a Calmer lock, lease chains move to the new identity with the record paths rewritten, and every refusal is decided before the first change. `tests/worktrees/move.test.mjs` runs real git and the real chain seams.
