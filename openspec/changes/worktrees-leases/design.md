## Context

Plan section 7 (worktrees, identity, leases, handoff, safe cleanup). Variant B of the lease design is minimal: no liveness probes in v2.0.0. Calmer develops itself with these commands after wave 2: development worktrees are taken over with `adopt`.

## Identity rules

One test group per rule; the fixtures are main checkout, linked, detached, nested native worktree, subdirectory, inside `.git`, `insteadOf`, `worktreeConfig` override, two clones of one remote and no origin.

1. Origin is read from the common config, so `insteadOf` does not change it; `doctor` warns when a `worktreeConfig` override differs.
2. No origin gives `local/<sha256(realpath(common-dir))[:16]>`; `fingerprint.json` stores the root-commit sha so `doctor` can offer `config move`.
3. Main checkout means git-dir equals common-dir, never a path prefix.
4. Hooks resolve the repository from the payload, never from the hook process's cwd.
5. A worktree maps to its lease by `path` and `common_dir`, never by branch.
6. A `cwd` inside `.git` or outside any work tree is "no repo": commands exit 2.

## Leases

- Chain per key: `leases/<host>/<owner>/<repo>/<key>/<epoch>.json`. Record `{v, key, branch, path, common_dir, epoch, state, client, session_id, created_at}`, plus `creator_pid` and `creator_start` in `creating` and `pruning` records only.
- Holder is the root session id; only `agent.kind: main` leases. Compare-and-swap on the head epoch through `link()`; a stale epoch exits 5; fsync of file and directory; malformed records are quarantined.
- `work` claims first, then runs `git worktree add --lock --reason "calmer key=<key>"`. `release` writes its epoch and then unlocks only Calmer locks. One branch per key.
- `adopt` is silent for the same session or a released lease and asks once otherwise; it prints the measured state and the warning that the previous session may still be running.
- Repository rename (`config move`): worktrees under the old folder move with `git worktree move -f -f` only when their lock reason is `calmer key=<key>`. Choice: `-f -f` over unlock, move, relock, because it is one git call that keeps the lock the whole time, so a crash never leaves a worktree unlocked, and a lock that is not Calmer's is refused before anything moves. The chains are copied newest first to the new identity with their `path` rewritten, then removed from the old one, so a rerun resumes and the head is always present. Mid-flight (`creating`, `pruning`) heads and a clashing chain at the new identity refuse the move with exit 5.

## Crash repair

`worktrees repair` runs first in `status`, `work` and `adopt` on a key whose head is `pruning` or `creating`. Four rules: `pruning` with the worktree registered writes the previous state back and relocks; `pruning` with the worktree gone and a pin equal to the tip finishes the prune; `pruning` with the worktree gone and no pin alerts and writes `released`; `creating` with a dead `creator_pid`, or a different `creator_start`, is quarantined and its registered worktree is listed as untracked. A `pruning` head whose `creator_pid` is alive with a matching `creator_start` is left alone, and a prune whose closing `released` append loses the compare-and-swap is reported as failed (D1123).

## Cleanup

- Preview table, per-repo checklist, `preview-id`; `--apply <preview-id>` needs the agent's question and the client hook's native question (Codex denies with a terminal instruction).
- Only worktrees with the Calmer lock reason are candidates. Merged means the tip equals the PR's merged head sha, or the content is in origin's default branch by `git merge-tree`.
- Order: `pruning` epoch, pin, unlock, remove, branch delete; relock and restore on failure. Never `-f` on a dirty tree; `--all-merged` does not exist.
- Pins are unique local refs `refs/calmer/pruned/<branch>/<UTC>-<sha7>` created with an old-value check and verified before `git branch -D`.
- Calmer's own git calls run with `-c core.hooksPath=/dev/null -c core.fsmonitor=false`.

## Client interplay and copy list

Never point `OMP_WORKTREE_DIR`, `worktree.base` or the Codex worktree root at the Calmer root. `doctor` prints exact per-repo snippets for Claude `additionalDirectories` and Codex `writable_roots` and never edits client config. The copy list is `worktrees.copy_list` plus a read-only `.worktreeinclude`: copy, never symlink, refuse `..`, never overwrite, `.env` only when listed.

## Tests

16 processes race for one key; crash injection at every step of add, release, adopt and prune, each asserting the `repair` outcome; poisoned and malformed records; renamed branch; second clone; collisions; sweep survival; the prune cases (ignored files, dirty, squash-merged and pinned, foreign worktrees untouched, changed candidate set refused, prune racing `adopt` and `work`, commits after the squash, pin collisions); two live sessions on one worktree; a no-origin folder move with a root-commit match.
