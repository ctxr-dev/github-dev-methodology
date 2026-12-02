## Why

`archive` accepts a merge that `openspec validate --all --strict` rejects. The change-level validation does not measure the text of a MODIFIED requirement, so `amend-gate-unavailable` archived with exit 0 and left `npm run openspec:check` red: two requirements of `process/local-gate` held more than 500 characters. The owner archives the active changes one by one, and a red tree after one archive does not say which change broke it.

## What changes

- MODIFIED `process/archive-chain`, requirement "The main specs are re-read after the archive": when the re-read passes, the script runs `openspec validate <capability> --strict --type spec` for each capability of the delta, and a failure refuses the archive, restores `openspec/` and writes no receipt.
- `tests/tools/openspec/archive.mjs`: `validateFailures` takes the name and the type of the item, and `mergedSpecFailures` runs the re-read first and the validation only after a clean re-read.
- `tests/openspec/archive-sandbox.mjs`: the fake `openspec` takes `specValidateExit` for the validation of a spec.
- `tests/openspec/archive-reread.test.mjs`, `tests/openspec/archive.test.mjs`: the red tests for the refusal, the order of the calls and the skipped validation.
- `docs/dev/openspec.md`: the archive row names the validation of the merged specs.

## Out of scope

- `openspec validate --all --strict` after the archive. It also fails for a spec or a change that the archive did not touch, and the script would refuse an archive for a fault that it did not cause.
- A new check name in the receipt. The validation belongs to `specs`, so the receipts that exist stay valid.

## Impact

- An archive whose merged spec fails the strict validation exits 1 and leaves `openspec/` as it was, where it exited 0 and left `npm run openspec:check` red.
- One more `openspec validate` call per capability of the delta, after the archive.
