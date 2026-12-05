## 1. Layers and registry

- [x] 1.1 Write the layer reader and writer: the file shape, the scope stamp check, the wrong-layer error and the atomic `set` of one key.
- [x] 1.2 Write the registry loader over `loadFolder` with the duplicate-id check, and the rows of the structural keys in `work-structure.json` and `provider.json`.
- [x] 1.3 Write `resolve` with phase 1, phase 2, tombstones and the global-only mode, and the golden resolution tables for all three.
- [x] 1.4 Write `keys-catalog.mjs` and the generated key catalog; make the generator test regenerate it with no diff. The catalog is committed at `tests/fixtures/config/keys-catalog.md`, because `references/` belongs to `skill-surfaces`.

## 2. Config command

- [x] 2.1 Write `config.mjs` with `set` and `explain` (the flag set included).
- [x] 2.2 Write the affected-repositories preview for a global or org write, and the preview-and-exit-4 path for `permissions.*`, `active` lowering and `sessionContext` writes (the filtered value shown in the question).
- [x] 2.3 Write the activation rules: `isActive` and the global locks that reach a repository that is not set up (`globalOnly` in `clients/state.mjs`, pinned by `tests/config/state-locks.test.mjs`). The consumers that stay silent, show "not set up here" or enforce the locks are `init-harness`, `doctor` and `authority-core`.
- [x] 2.4 Write `config move` for the repository layer and the worktree paths.
- [x] 2.5 Move the leases and the Calmer-locked worktrees with `config move` through `moveRepositoryWork` of `worktrees-leases`; `tests/config/move-work.test.mjs` runs real git on a held lease, a released chain, a foreign lock and a rerun. Done: `config move` also carries `fingerprint.json` with `config.json` through `core/config/move-fingerprint.mjs` (`tests/config/move-fingerprint.test.mjs`), and `tests/seams/fingerprint-chain.test.mjs` runs the real `calmer doctor`, which names the rename by the node id stored in that file, then the real `calmer config move`, after which the same-fingerprint line is printed and the rename line is gone.
- [x] 2.6 Write `config guard off|on [--for]`: terminal only, copy items 36, 75 and 76, default 1 hour, at most 24 hours (the orchestrator's decision; D547).
- [x] 2.7 Write `config unset`, which inherits a key or one entry again and refuses `active` and `permissions.*`.
- [x] 2.8 Put `config move` behind a preview: `config move <old> <new>` writes a `config-move` preview and exits 0 with nothing moved, and `config move <old> <new> --apply <id>` moves what the preview names, so the hook can ask the owner before a layer with locks leaves its name. `tests/config/move-preview.test.mjs` covers the plan, the apply, the refusals and the newer-format exit 6; the callers in `tests/config`, `tests/seams` and `e2e` plan and then apply.

## 3. Profiles

- [x] 3.1 Write `assets/profiles/*.json` for `branches-only`, `flow`, `scrum`, `initiative-roadmap`, `oss-tracking`, `solo` and `pr-only`, and the schema that validates built-in and custom profiles.
- [x] 3.2 Write the reserved-id check for custom profiles and the `doctor` list of repositories per custom profile (the `config-registry.mjs` doctor check). The `doctor` change calls `customProfileUsage`.
- [x] 3.3 Write the `validate release` check of this slice: every registry file loads, every profile validates, every golden row passes.

## 4. Tests

- [x] 4.1 Test the golden tables for phase 1, phase 2 and the global-only mode, tombstones, the wrong-layer error, the scope stamp, activation, the affected-repositories preview, `explain`, `config move` and reserved profile ids.
- [x] 4.2 Test that policy is read from the user's layers only, and that a write to a `sessionContext` key shows its filtered value in the question.
- [x] 4.3 Run the hardening cases C142 and C176.

## 5. Slices that consume the registry

- [x] 5.1 Assert the lock keys and the defaults over the whole registry. Done: every consuming slice has merged its rows, `npm run gen` leaves the catalog unchanged, and `tests/config/whole-registry.test.mjs` pins every shipped row and default, the five lock keys at `ask`, `permissions.resolve_person_threads`, the absence of a metrics group, the defaults of the categories and the default-only keys.
- [x] 5.2 Per-profile defaults handed by the consumers. Done: the only `profile_derived` row is `worktrees.enabled`, and it is `true` on every profile, so no profile file carries `flags`; `tests/config/whole-registry.test.mjs` proves that a profile flag names only `profile_derived` rows, that it wins over the row default and that a flag on any other row is ignored.
- [x] 5.3 The `core/profiles` scenarios that run other commands. Done: `tests/config/profile-scenarios.test.mjs` runs `branches-only` with no GitHub call, `calmer work PROJ2-9` on `pr-only`, the `github` hint on `branches-only`, the `type:epic` label, the 91st child and a profile switch through the fake `gh` binary; `iterations extend` is covered by `tests/work-items/iterations.test.mjs` (preview prints and writes nothing).
- [x] 5.4 `init --decline`, `init --answers` and the repository-silent session start through the preview path and `isActive`. Done: `tests/config/activation-flow.test.mjs` runs all three through the `calmer` binary and the hook entry on Claude and Codex.

## 6. Codex rules refresh

- [x] 6.1 Write the failing dispatcher tests through `calmer.mjs`, then call `refreshCodexRules` from the `config set --apply` path for a global `permissions.*` key: the inputs travel in `env`, the entries come from the global layer only, and a declined (absent) file stays absent.
