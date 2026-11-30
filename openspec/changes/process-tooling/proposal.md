# Process tooling

## Why

The Calmer v2 plan is final. From now on the specs, not the plan, are the source of truth, and every change must be checked by tools that do not depend on GitHub. OpenSpec 1.14.1 has known bugs (#2053 drops delta text, #1387 overwrites an earlier change's requirement) that need guards before the first archive.

## What changes

- The decision ledger in `docs/decisions/`, the ownership files in `openspec/ownership/` and the generated OpenSpec files for Claude Code, Codex and OMP, pinned in `openspec/pin.json`.
- The text guards (`delta-lint`, `disjoint`, `prefix`, `refs`, `ledger`), the archive script with its receipt chain and `fingerprint`, and the `pin`, `validate` and `skills-exclusion` guards, all run from `tests/tools/openspec/cli.mjs`.
- The local gate in `tests/tools/gate/`: `npm run check` writes an evidence record, the pre-push hook refuses a tree that no record covers, and `npm run merge` is the only merge path.
- `npm run dev:bootstrap` for the owner's terminal.
- `.github/workflows/ci.yml` is deleted; `release.yml` stays.
- The rules in `AGENTS.md` and `docs/dev/openspec.md`.

## Capabilities

`process/guards-text`, `process/archive-chain`, `process/generated-files`, `process/local-gate`, `process/dev-bootstrap` and `process/flow`.
