## Why

On macOS the Finder hides folders whose names start with a dot, so the owner cannot open the working copies that Calmer makes under `~/.calmer/worktrees`. Decision D852 moves only the worktrees to a visible root. Leases, secrets, state, clones and repository layers stay in the hidden Calmer home. Decision D895 keeps the root and the home apart: the home is a protected tree whose only exemption for working files is its own `worktrees/` folder, so a root that overlaps the home would put every edit of a working copy under that protection, or the home under the working copies.

## What changes

- MODIFIED `release/layout`, requirement "Clones, leases and worktrees have their own home folders": worktrees live under `<worktrees root>/<host>/<owner>/<repo>/<folder>/`, next to the leases, clones and contributions that keep their folders. The other obligations of the old text are ADDED requirements of this change in the same capability, because each requirement has at most 500 characters (D1087) and an amend change may add beside a MODIFIED requirement (D1093): the root is the `worktrees.root` value of the home `config.json`, and the `worktrees/` folder inside the Calmer home when none is recorded; a new `calmer init` records `Calmer/worktrees` in the account folder, unless the user names another folder; no environment variable, flag or repository setting moves the root, and no command run under a client changes or removes it; the root never overlaps the Calmer home, so `calmer config set` and `calmer init` refuse such a folder and `calmer doctor` fails a recorded one; nothing moves an existing worktree; `calmer doctor` names the root in use.
- MODIFIED `release/layout`, requirement "Development of this repository uses the product layout": the worktrees of this repository sit in the worktrees root of the product layout, which is `~/.calmer/worktrees/…` while the Calmer home of the maintainer records no root.
- Code and in-place deltas, by owner. `core-seams`: the root functions of `core/paths.mjs` and the predicate `worktreesRootOverlap`; the `worktrees` entry of `homeTree` lists the folder inside the home only while that folder is the root in use, so no reader takes it for the root when another is recorded. `config-registry`: the registry row `worktrees.root` (global layer only), the refusal of `calmer config set` and `unset` under a client or without a terminal, and the refusal of an overlapping folder. `init-harness`: the question about the folder, asked once in a terminal, and the refusal of an overlapping answer. `worktrees-leases`: the doctor line for the root in use and the failed check for an overlapping one, and the lifecycle and handoff text that names the root. `doctor`: the PATH check leaves the entries below both roots out.

## Out of scope

- The decision rows D852 and D895, which the change `process-tooling` owns, in the pull requests `docs/process-tooling-d852` and `docs/process-tooling-d895`.
- The README footprint table and uninstall text, the install pages and the copy strings RV-580 to RV-586 and RV-730 to RV-732, which `docs-readme` owns.
- Moving or deleting an existing worktree. A machine whose home config records no root, such as the maintainer's, keeps `~/.calmer/worktrees` until the owner changes it.
- Protection of the recorded root against `rm -rf` by an agent: the protected-paths data of `authority-core` carries it.

## Impact

- A machine that ran `calmer init` before this change behaves as before.
- A machine that runs `calmer init` after it gets `~/Calmer/worktrees`, or the folder the user types, unless `<home>/worktrees` already holds work. Work is a file or link that is not operating system junk, at any depth, or a folder that init cannot list (D1047): the empty folders that `git worktree remove` leaves and a `.DS_Store` do not count.
- `calmer doctor` shows which root is in use, and warns when the OMP `worktree.base` in `config.yml` or the Codex worktree root (`CODEX_HOME`) is that root, lies inside it or holds it (D1048); its ok line says that the OMP project settings are not read (D1049).
- The ledger guard needs the rows D852 and D895 of the two process-tooling pull requests, and D1047 to D1049 of `docs/process-tooling-d1047-1049`: the pull requests land together.
