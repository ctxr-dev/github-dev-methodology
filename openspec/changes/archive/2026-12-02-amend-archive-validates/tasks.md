## 1. Test first

- [x] 1.1 Add the red tests in `tests/openspec/archive-reread.test.mjs` and `tests/openspec/archive.test.mjs`: a merged spec that fails the strict validation is refused and `openspec/` is restored, each capability of the delta is validated once after the archive, and a failed re-read skips the validation.

## 2. Archive

- [x] 2.1 Make `validateFailures` take the name and the type of the item and validate each capability of the delta after a clean re-read in `tests/tools/openspec/archive.mjs`.
- [x] 2.2 Add `specValidateExit` to the fake `openspec` in `tests/openspec/archive-sandbox.mjs`.
- [x] 2.3 Name the validation of the merged specs in the archive row of `docs/dev/openspec.md`.

## 3. Proof

- [x] 3.1 Archive `amend-gate-unavailable` in a throwaway tree that still holds its two long requirements and see the archive refused with `openspec/` restored, then archive it in a tree that holds the shortened text and see exit 0 and a green OpenSpec check.
- [x] 3.2 Run `tests/openspec`, `tests/repo-rules`, the OpenSpec check, the prefix guard and the strict validation of this change.
