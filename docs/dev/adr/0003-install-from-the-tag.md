# 0003. Every client installs from the GitHub tag

## Status

Accepted.

## Context

A user can install Calmer as a plugin or as an npm package. If the plugin followed the default branch, the two installs could run different code, and an update could arrive without the user asking for it.

## Decision

Every client installs the plugin from the GitHub tag `v<package version>`, so that the npm package and the GitHub source run identical code. Codex sets `auto_update=false` and a pinned `ref`. OMP uses the object-form pin that names the tag and not `main`, and the user runs `marketplace add` first, because an install without it falls back to the npm registry. The README lists the commands of each client, with the update and uninstall commands and the residue that an uninstall leaves behind.

## Consequences

- An update is a deliberate step: the user adds the marketplace again at the new tag.
- The install commands change with every release. The docs guard fails when the docs name a tag older than the package version. The commands are pinned in `tests/fixtures/docs/clients.json`.
- The README must say that the npm fallback of OMP is not the tagged GitHub source.
