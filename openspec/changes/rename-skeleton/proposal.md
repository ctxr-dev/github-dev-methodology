## Why

Calmer v2 replaces the v1 plugin `github-dev-methodology` and changes every name, the home tree and the module layout. Every later slice writes files under fixed paths, so the paths and names must be fixed first, by one mechanical change, before any slice starts. Without it two slices would decide the same folder twice, and the v1 names would leak into the new code.

## What changes

- The v1 plugin folder is deleted and replaced by the skeleton under `plugins/calmer/` (decision A: nothing is moved). The plugin manifests, the plugin `package.json` and the skill folder take the name `calmer`. The v1 tests are removed.
- The skeleton of the skill folder, the scripts folder (core, providers, clients, commands) and the assets folders is created, so that each later slice owns a prefix in a folder that already exists. SKILL.md and the references folder are not created here; `skill-surfaces` and `contribute-fix-back` add them.
- The capability `release/layout` states the names (brand, CLI, plugin, marketplace, repository, sandbox, npm, domain, strings), the home tree and the sentinel, the module and folder layout, the repository root, and what Calmer writes.
- The repo-rules and import-rule tests run on the skeleton, and a search for the v1 names hits only an allowlist. The allowlist holds pending entries for files that later changes rewrite: both marketplace files and `CHANGELOG.md` (`release`), `README.md` and `AGENTS.md` (`docs-readme`). Each of those changes removes its entry.

## Capabilities

### New capabilities

- `release/layout`: names, home tree, module layout, folder layout and the footprint of Calmer v2.

### Modified capabilities

None.

## Impact

- Wave 1, no dependency. Every other change needs it.
- Files: the new folders and manifests under `plugins/calmer/**` and the removal of the v1 plugin folder.
- The marketplace files at the repository root and the release steps belong to the `release` change; they stay v1 until then. The root `package.json` is handed to `test-harness` (npm scripts) and `release` (version bump).
