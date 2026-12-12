## Why

The amend changes `amend-worktrees-visible-root` and `amend-layout-secrets-folder` changed the requirements "Clones, leases and worktrees have their own home folders" and "The skill folder holds references and assets by kind" of `release/layout`. Each requirement had grown past the limit of 500 characters (R3-HA-8, D1087). An amend change is MODIFIED-only, so the obligations that no longer fit in the modified requirement move into ADDED requirements of the change that owns `release/layout`, which is `rename-skeleton`. No clause of the old text is dropped.

## What changes

- ADDED `release/layout`, from the worktrees root of `amend-worktrees-visible-root`: "The worktrees root is the recorded folder or the legacy folder", "A new init records a visible worktrees root", "Only the home config sets the worktrees root", "The worktrees root stays outside the Calmer home", "Nothing moves an existing worktree" and "The doctor names the worktrees root in use". The amend change keeps the requirement about the folders of leases, worktrees, clones and contributions.
- ADDED `release/layout`, from `amend-layout-secrets-folder`: "The assets folder has no secrets folder of its own". The amend change keeps the list of assets subfolders with the kind of file in each.

## Capabilities

`release/layout` (added requirements).

## Out of scope

- The code, the tests and the decision rows of the two amend changes, which their own pull requests carry.

## Impact

- The layout spec states each obligation in one requirement of at most 500 characters, with a scenario that tests it.
