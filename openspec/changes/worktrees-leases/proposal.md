## Why

Parallel agents step on each other when they share one checkout, and a cleanup that deletes a worktree can lose commits or unsaved files. Calmer needs worktrees that one session claims before git touches the disk, a lease that survives crashes without a liveness probe, a handoff that never takes work silently from a live session, and a cleanup that previews, confirms twice, pins the branch tip and only then deletes.

## What changes

- `work` claims a lease and then adds one locked worktree at the Calmer layout; `release` is the handoff; `adopt` takes over a worktree, including one made by plain `git worktree add` and the legacy v1 folder, without moving it.
- Leases are chains of record files, one per epoch, changed only by compare-and-swap on the head epoch. They carry no heartbeat, TTL or liveness evidence in v2.0.0.
- `worktrees repair` restores a key whose head is `pruning` or `creating` after a kill, by evidence it can observe.
- `worktrees list` shows the leased worktrees, the untracked ones, the remote-only PRs of mine and a foreign-worktree table (the three clients' roots plus a user list). Client-native worktrees are never leased or cleaned.
- `cleanup [--only worktrees|state]` previews, needs two confirmations, recomputes before it applies, takes a `pruning` epoch, pins the tip under `refs/calmer/pruned/*`, then removes the worktree and deletes the branch.
- The copy list copies files into a new worktree and never links them.

## Capabilities

### New capabilities

- `worktrees/lifecycle`: `work`, `release`, `worktrees add|list`, foreign roots, copy list, client interplay.
- `worktrees/cleanup`: the preview, the confirmations, the candidate rules, the prune order, pins and state cleanup.
- `leases/identity`: repository and worktree identity rules, the lease record, the holder and the compare-and-swap.
- `leases/handoff`: `adopt`, `release` as the handoff, alerts and crash repair.

### Modified capabilities

None.

## Impact

- Wave 2. Needs `rename-skeleton`, `core-seams` and `secrets-core`.
- Files: `core/leases`, `core/worktrees`, the data file `foreign-roots.json`, the commands `work`, `release`, `adopt`, `cleanup` and `worktrees`, and the slice's registry rows, sink, doctor check and release check.
- Evidence, claims and the context pack are optional provider capabilities with a git-only default. `work` prints lease lines only until the context pack lands.
- The hook rules for raw git forms and the write fence belong to the authority and fence changes; this change states only what cleanup relies on.
