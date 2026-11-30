# Amend prefix for archive pull requests

## Why

The guarded archive writes the dated archive folder, the receipt and the main specs of the change. `prefix` refused every archive pull request because those paths lie outside the change's prefixes (found when archiving `rename-skeleton`).

## What changes

- `prefix` also allows the archive outputs of the change that the branch names, and only of that change.

## Capabilities

`process/guards-text` (modified).
