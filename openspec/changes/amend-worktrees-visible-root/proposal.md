## Why

On macOS the Finder hides folders whose names start with a dot, so the owner cannot open the working copies that Calmer makes under `~/.calmer/worktrees`. Decision D852 moves only the worktrees to a visible root. Leases, secrets, state, clones and repository layers stay in the hidden Calmer home.

## What changes

- MODIFIED `release/layout`, requirement "Clones, leases and worktrees have their own home folders": worktrees live under a worktrees root. The root is the `worktrees.root` value of the home `config.json`, and the `worktrees/` folder inside the Calmer home when none is recorded. A new `calmer init` records `Calmer/worktrees` in the account folder, unless the user names another folder. Nothing moves an existing worktree. No environment variable, flag or repository setting moves the root, and no command run under a client changes it. `calmer doctor` names the root in use.
- Code, by owner: `core-seams` gains `worktreesRoot`, `worktreeRoots`, `recordedWorktreesRoot`, `defaultWorktreesRoot` and `legacyWorktreesRoot` in `core/paths.mjs`, and `worktreesDir` follows the root. `config-registry` gains the registry row `worktrees.root` (global layer only) and the refusal of `calmer config set` and `unset` under a client or without a terminal. `init-harness` asks once for the root in a terminal and records it. `worktrees-leases` and `doctor` name the root in use and leave the entries below both roots out of the PATH check.

## Out of scope

- The decision row D852, which the change `process-tooling` owns, in the pull request `docs/process-tooling-d852`.
- The README footprint table and uninstall text, the install pages and the copy strings RV-580 to RV-586, which `docs-readme` owns, in the pull request `docs/docs-readme-rv-580-587`.
- Moving or deleting an existing worktree. A machine whose home config records no root, such as the maintainer's, keeps `~/.calmer/worktrees` until the owner changes it.
- Protection of the recorded root against `rm -rf` by an agent: the protected-paths data of `authority-core` still names only the Calmer home.

## Impact

- A machine that ran `calmer init` before this change behaves as before.
- A machine that runs `calmer init` after it gets `~/Calmer/worktrees`, or the folder the user types, unless `<home>/worktrees` already holds a worktree.
- `calmer doctor` shows which root is in use.
- The ledger guard needs the row D852 of `docs/process-tooling-d852`: the two land together.
