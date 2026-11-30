## 1. Layers and registry

- [ ] 1.1 Write the layer reader and writer: the file shape, the scope stamp check, the wrong-layer error and the atomic `set` of one key.
- [ ] 1.2 Write the registry loader over `loadFolder` with the duplicate-id check, and the rows of the structural keys in `work-structure.json` and `provider.json`.
- [ ] 1.3 Write `resolve` with phase 1, phase 2, tombstones and the global-only mode, and the golden resolution tables for all three.
- [ ] 1.4 Write `keys-catalog.mjs` and the generated key catalog; make the generator test regenerate it with no diff.

## 2. Config command

- [ ] 2.1 Write `config.mjs` with `set`, `explain` (the flag set included) and `move`.
- [ ] 2.2 Write the affected-repositories preview for a global or org write, and the preview-and-exit-4 path for `permissions.*`, `active` lowering and `sessionContext` writes (the filtered value shown in the question).
- [ ] 2.3 Write the activation rules: silence in a repository that is not set up, and the global locks that reach it.

## 3. Profiles

- [ ] 3.1 Write `assets/profiles/*.json` for `branches-only`, `flow`, `scrum`, `initiative-roadmap`, `oss-tracking`, `solo` and `pr-only`, and the schema that validates built-in and custom profiles.
- [ ] 3.2 Write the reserved-id check for custom profiles and the `doctor` list of repositories per custom profile (the `config-registry.mjs` doctor check).
- [ ] 3.3 Write the `validate release` check of this slice: every registry file loads, every profile validates, every golden row passes.

## 4. Tests

- [ ] 4.1 Test the golden tables for phase 1, phase 2 and the global-only mode, tombstones, the wrong-layer error, the scope stamp, activation, the affected-repositories preview, `explain`, `config move` and reserved profile ids.
- [ ] 4.2 Test that policy is read from the user's layers only, and that a write to a `sessionContext` key shows its filtered value in the question.
- [ ] 4.3 Run the hardening cases C142 and C176.
