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

## Review round 2 (worktrees-leases)

- **D920** `active` Calmer's own git calls count untracked files whatever the user has set in `status.showUntrackedFiles` (R2-WT-1, review round 2). Every Calmer git call carries `-c status.showUntrackedFiles=normal` in the shared argument prefix of `core/worktrees/git.mjs`, which is the value git uses when nothing is set. The dirty check of cleanup, the list of ignored folders in the preview and the status that `git worktree remove` runs for itself then see an untracked file, because an option on the command line outranks every config file. One place for the value keeps the removal call free of options. The rejected variant is `--untracked-files=normal` on each status call of Calmer: it leaves the status of `git worktree remove` to the config of the user, so a file that appears after the last check is deleted with the tree. Pull request `fix/worktrees-leases-untracked`. The mutant ids M1220 to M1223.
- **D921** `active` A released worktree that Calmer made is a cleanup candidate (R2-WT-2, review round 2). `release` unlocks its worktree (D062, D068), so the lock reason cannot be the only test of a Calmer worktree, or the order that the docs give, release and then cleanup, never cleans. Besides the locked worktrees, a worktree is a candidate when it has no lock at all, its lease head is `released`, the branch checked out is the branch of the lease, and its path lies under the Calmer worktree folder of the repository. Every other rule of the locked path applies unchanged (D003, D076): merged, no unsaved file, the pin before the removal, two confirmations. A lock of another tool, a held lease, no lease, a path outside the folder and another branch keep the worktree. The lease stays `released`, and `cleanup --only state` removes the chain 30 days after the worktree and the branch are gone. The rejected variant is to change the documented order, because a worktree whose lease is held is in use and cleanup cannot take it. Pull request `fix/worktrees-leases-released-cleanup`. The mutant ids M1224 to M1227.

## Review round 3 (worktrees, init and doctor)

- **D1047** `active` `calmer init` reads the legacy `worktrees/` folder of the Calmer home as holding work only when something real is in it (R3-WT-8, review round 3). `git worktree remove` and `calmer cleanup` leave the empty host, owner and repository folders behind, and the Finder writes a `.DS_Store` into every folder the owner opens, so a folder that is not empty is not proof of a working copy, and the old test kept the hidden folder for the macOS owner whom D852 meant to serve. The folder holds work when a file or link that is not operating system junk lies in it at any depth, or when it, or a folder in it, cannot be listed. Empty folders, the files `.DS_Store`, `._*`, `.localized`, `Thumbs.db`, `desktop.ini` and `.directory`, and the folders `.Spotlight-V100`, `.Trashes`, `.fseventsd`, `.TemporaryItems` and `.AppleDouble` are not work. The test looks at files and not at the worktrees that git knows, because init runs with no repository, and it errs toward keeping the old folder: a path that cannot be read is work. The rejected variant is to look for a `.git` file at depth four, which misses a leftover folder with files in it and has no answer for a path that cannot be read. Pull request `fix/init-harness-r3wt8`. The mutant ids M1605 to M1610.
- **D1048** `active` `calmer doctor` reads the OMP worktree base and the Codex worktree root and compares both with the worktrees root in use (R3-WT-6, review round 3). The OMP base is the `base` line of the `worktree:` block in `config.yml` of the OMP agent folder (`PI_CODING_AGENT_DIR`, else `.omp/agent` in the account folder), where a value that starts with `~/` means the account folder, and `OMP_WORKTREE_DIR` is read as before. The Codex root is `worktrees` inside `CODEX_HOME`, else inside `.codex` of the account folder, which is the `codex-home` row of `foreign-roots.json`. A value that is the root in use, lies inside it or holds it makes the `client-roots` line warn, as `OMP_WORKTREE_DIR` already did; no such value leaves the line ok. Doctor reads files and writes none, and runs no client. Before this row `doctorChecks` never passed either value, so the line said ok whatever the settings were. Pull requests `fix/doctor-r3wt6` and `fix/worktrees-leases-r3wt6`, which land together. The mutant ids M1611 to M1614.
- **D1049** `active` The check of D1048 states what it does not read (R3-WT-6, review round 3). It does not read the OMP project settings, an OMP `worktree.base` written in any form other than a `worktree:` block with a `base:` line, or the Codex configuration file, so a root that only those name is not found. Doctor does not hide the gap: the line that reports the two values it read also says that the OMP project settings are not read, so a clean result is never read as a complete one. Pull request `fix/doctor-r3wt6`.
