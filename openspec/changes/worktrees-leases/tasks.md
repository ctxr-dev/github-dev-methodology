## 1. Identity and leases

- [ ] 1.1 Write the identity tests (the six rules and their fixtures), then the code in `core/worktrees`.
- [ ] 1.2 Write the lease chain, record validation, quarantine and compare-and-swap in `core/leases`; test 16 processes racing for one key.
- [ ] 1.3 Test crash injection at every step of add, release, adopt and prune, asserting the `repair` outcome.

## 2. Commands

- [ ] 2.1 Write `work` (claim before git, one branch per key) and `release` (epoch first, only Calmer locks).
- [ ] 2.2 Write `adopt` with the silent and asking cases, the measured state and the warning; test a plain `git worktree add` worktree and the legacy v1 folder as fixtures.
- [ ] 2.3 Write `worktrees add|list|repair`; write the data file `foreign-roots.json` and the user list `worktrees.foreign_roots`.
- [ ] 2.4 Write the copy list and `.worktreeinclude` handling.

## 3. Cleanup

- [ ] 3.1 Write `cleanup [--only worktrees|state]`: the preview, `--apply <preview-id>`, the recompute and the skip rules.
- [ ] 3.2 Write the prune order, the pin with its old-value check and the candidate rules; test ignored files, dirty, squash-merged and pinned, foreign worktrees, a changed candidate set, racing `adopt` and `work`, commits after the squash and pin collisions.
- [ ] 3.3 Test that a Calmer-locked worktree survives `git worktree prune` and each client's own cleanup in an isolated config dir; record a client with no runnable entry point as "not run".

## 4. Slice files

- [ ] 4.1 Add the registry rows, the slice sink file, the doctor check (worktree override, client roots, snippets) and the release check, found by file name.
- [ ] 4.2 Make evidence, claims and the context pack optional capabilities with a git-only default; `work` prints lease lines only until the pack lands.
- [ ] 4.3 Run the section 7 tests, crash repair included.
