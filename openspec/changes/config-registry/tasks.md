## 1. Layers and registry

- [x] 1.1 Write the layer reader and writer: the file shape, the scope stamp check, the wrong-layer error and the atomic `set` of one key.
- [x] 1.2 Write the registry loader over `loadFolder` with the duplicate-id check, and the rows of the structural keys in `work-structure.json` and `provider.json`.
- [x] 1.3 Write `resolve` with phase 1, phase 2, tombstones and the global-only mode, and the golden resolution tables for all three.
- [x] 1.4 Write `keys-catalog.mjs` and the generated key catalog; make the generator test regenerate it with no diff. The catalog is committed at `tests/fixtures/config/keys-catalog.md`, because `references/` belongs to `skill-surfaces`.

## 2. Config command

- [x] 2.1 Write `config.mjs` with `set` and `explain` (the flag set included).
- [x] 2.2 Write the affected-repositories preview for a global or org write, and the preview-and-exit-4 path for `permissions.*`, `active` lowering and `sessionContext` writes (the filtered value shown in the question).
- [x] 2.3 Write the activation rules: `isActive` and the global locks that reach a repository that is not set up (`unsetRepoLock`). The consumers that stay silent, show "not set up here" or enforce the locks are `init-harness`, `doctor` and `authority-core`.
- [x] 2.4 Write `config move` for the repository layer and the worktree paths.
- [ ] 2.5 Move the leases and the Calmer-locked worktrees with `config move` through `moveRepositoryWork` of `worktrees-leases`; `tests/config/move-work.test.mjs` runs real git on a held lease, a released chain, a foreign lock and a rerun. Open: the `doctor` lookup of a rename through the GitHub node id in `fingerprint.json` belongs to `doctor`.
- [x] 2.6 Write `config guard off|on [--for]`: terminal only, copy items 36, 75 and 76, default 1 hour, at most 24 hours (the orchestrator's decision; D547).
- [x] 2.7 Write `config unset`, which inherits a key or one entry again and refuses `active` and `permissions.*`.

## 3. Profiles

- [x] 3.1 Write `assets/profiles/*.json` for `branches-only`, `flow`, `scrum`, `initiative-roadmap`, `oss-tracking`, `solo` and `pr-only`, and the schema that validates built-in and custom profiles.
- [x] 3.2 Write the reserved-id check for custom profiles and the `doctor` list of repositories per custom profile (the `config-registry.mjs` doctor check). The `doctor` change calls `customProfileUsage`.
- [x] 3.3 Write the `validate release` check of this slice: every registry file loads, every profile validates, every golden row passes.

## 4. Tests

- [x] 4.1 Test the golden tables for phase 1, phase 2 and the global-only mode, tombstones, the wrong-layer error, the scope stamp, activation, the affected-repositories preview, `explain`, `config move` and reserved profile ids.
- [x] 4.2 Test that policy is read from the user's layers only, and that a write to a `sessionContext` key shows its filtered value in the question.
- [x] 4.3 Run the hardening cases C142 and C176.

## 5. Open, owned by other changes

- [ ] 5.1 Open: the registry rows of the seven categories, the five lock keys, `permissions.resolve_person_threads`, the default-only keys and their built-in defaults are written by the slices that consume them (`authority-core`, `reviewers-watch`, `naming-engine`, `work-items`, `worktrees-leases`, `outcomes-attention`, `selfheal-drift`, `change-host`). Once they merge, `npm run gen` refreshes the catalog and the lock-key and default assertions of `config/keys` can run over the whole registry.
- [ ] 5.2 Open: the default flags of each profile (`flags` in the profile files) are empty, because the `profile_derived` rows belong to the consuming slices; each consumer hands its per-profile defaults to this change.
- [ ] 5.3 Open: the `core/profiles` scenarios that run other commands (no GitHub call on `branches-only`, `calmer work PROJ2-9`, the `type:epic` label, the 91st child, `iterations extend`, a profile switch) belong to `work-items`, `status-context-split`, `worktrees-leases` and `doctor`.
- [ ] 5.4 Open: `init --decline`, `init --answers` and the repository-silent session start call the preview path and `isActive` of this change; they belong to `init-harness`.

## 6. Codex rules refresh

- [x] 6.1 Write the failing dispatcher tests through `calmer.mjs`, then call `refreshCodexRules` from the `config set --apply` path for a global `permissions.*` key: the inputs travel in `env`, the entries come from the global layer only, and a declined (absent) file stays absent.
