## Why

Calmer v2.0.0 must reach users in a way that is checked, repeatable and reversible: the release candidate is proven on the dev machine, merged, renamed, tagged and published without a long-lived token, and the v1 plugin and its traces are removed from three clients, two consumer repositories and the machine. Wave 5 of the plan (sections 15 to 18) holds these rules. Without a specification, a green suite could still ship a tree that no record covers, or leave a repo with no merge guard, or call the cleanup done while v1 residue is left.

## What Changes

- The release sequence is fixed: integrate, review and secure; merge through the guarded merge command; the owner renames the repository; tag `v2.0.0`; publish through npm trusted publishing; the owner installs v2.
- The release evidence is one record, `evidence/release.json`, with five sections for the fingerprint of the release tree. `release.yml` and `publish.yml` only verify it, read-only. `plugins/calmer/integrity.json` is a tripwire list of file digests.
- The legacy cleanup removes the v1 plugin from Claude Code, Codex and OMP, deletes the old home, cleans TradingTune and the ctxr-dev umbrella by one PR each, clears old branches and legacy worktrees, and ends in a residue audit whose sweep output equals an allowlist.
- The definition of done lists 18 items that all gate the tag, with no slip order. Work that is deferred (v2.1, v2.2, later), never taken or declined is recorded.
- Rollbacks of the rename, the publish, the uninstall, the consumer PRs and in-place edits are documented in `docs/dev/release.md`.

## Capabilities

### New Capabilities

- `release/sequence`: the release steps, the evidence record, the publish chain, the owner steps and the rollbacks of rename and publish.
- `release/legacy-cleanup`: the v1 inventory, the cleanup steps, the residue audit and the cleanup rollbacks.
- `release/definition-of-done`: the items that gate v2.0.0 and the deferred and declined work.

### Modified Capabilities

None.

## Impact

- Files owned: `CHANGELOG.md`, `.claude-plugin/marketplace.json`, `.agents/plugins/marketplace.json`, `plugins/calmer/integrity.json`, `evidence/release.json` and the release sinks, doctor check and `validate release` module of the plugin.
- Depends on the changes `docs-readme`, `e2e`, `evals` and `contribute-fix-back`. It runs in wave 5, after every slice change is archived.
- Touches machines and repositories outside this one only through owner-approved steps: client lifecycle commands, two consumer PRs and the npm and GitHub administration of the owner.
- Out of scope: everything that section 17 defers or declines.
