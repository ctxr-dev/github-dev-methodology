# Decisions: worktrees

## Config / install / rename (locked earlier)

- **D003** `active` Prune: dry-run table by default (Markdown, readable in console and desktop apps) + plan-id; double confirmation (agent ask + client hook ask/confirm; Codex blocks); no bulk prune without double confirmation; merged = PR merged OR content in origin default (merge-tree), always confirmed with user.

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D076** `active` Keep `rdm worktrees add`; do not redirect client-native worktree bases; defer the Claude WorktreeCreate hook.

## Competitive review (local://comp-synthesis.md) — owner answers

- **D110** `active` B3: worktree bootstrap copy in v2.0.0 (`.worktreeinclude` read-only + home copy list; copy, no symlinks, no `..`, never overwrite); the setup command moves to v2.1.

## D re-examined (local://reject-{state,surfaces,coordination}.md) — owner accepted the full verdict table

- **D119** `active` Prune may delete squash-merged branches when the PR is merged and the tip is pinned under `refs/calmer/pruned/<branch>`, with confirmation in the preview. Pinning ships in v2.0.0 with prune.

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D177** `active` Worktree folder in own-rules mode: named by the work key (`ABC-123`); with no key, a short slug plus a 4-character suffix.

## Visible worktrees root (owner answer 2026-12-05)

- **D852** `active` Worktrees live in a visible folder, not in the hidden Calmer home. On macOS the Finder hides folders whose names start with a dot, so the owner could not open the working copies under `~/.calmer/worktrees`. Only worktrees move. Leases, secrets, state, clones and repository layers stay in `~/.calmer`.
  - `calmer init` in a terminal asks for the worktrees root once and records its real path as `worktrees.root` in the `config.json` of the Calmer home. The default is `Calmer/worktrees` in the account folder.
  - Every reader takes the root from that config and never from the environment, a flag or a repository setting. The key lives on the global layer only and is protected like the other home settings: under a client, or without a terminal, `calmer config set`, `calmer config unset` and the apply of a stored preview refuse it, so an agent cannot change it.
  - A home config with no recorded root keeps `worktrees/` inside the Calmer home. Existing machines, including the maintainer's, therefore keep working with no migration, and only a new `calmer init` writes the new default. Nothing moves an existing worktree.
  - The write fence, the self-protection row that asks before a working copy is removed, the leases, `calmer cleanup`, `calmer worktrees list`, `adopt` and `repair`, and the `calmer doctor` snippets for Claude `additionalDirectories`, Codex `writable_roots` and `OMP_WORKTREE_DIR` all use the root in use, and `calmer doctor` names it.

## Worktrees root and the Calmer home (2026-12-05)

- **D895** `active` The worktrees root of D852 never overlaps the Calmer home. The home is a protected tree, and its only exemption for working files is its own `worktrees/<host>/<owner>/<repo>/<folder>/`, so a root that is the home, lies inside it (except `worktrees/` itself) or holds it would put every edit of a working copy under the protection of the home, or put the home under the working copies. `calmer config set` and the question of `calmer init` refuse such a folder and write nothing, and `calmer doctor` fails a recorded root that overlaps the home. A reader still honours a recorded value, so a hand-edited config never orphans a lease.

## Self-protection of the worktrees root (2026-12-06)

- **D837** `active` The authority guard refuses `rm -rf`, every other recursive delete and every move of the folder that holds the working copies, taken as a whole. The folders are the worktrees root that `worktrees.root` records in the `config.json` of the Calmer home and the `worktrees` folder inside the Calmer home that D852 left as the old default. The refusal is a deny and not an ask, and the reason tells the owner to run the command in a terminal. Work inside the folder is not blocked: a working copy and the files below it stay open under the recorded root, and keep the ask of the Calmer home below the home. The `protected-paths` data of `authority-core` carries the entry, so the guard follows the recorded value, reads it with the helper that the leases and `calmer doctor` use, and no code names a path. See D852 and D895.
