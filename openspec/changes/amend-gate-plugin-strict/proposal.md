## Why

The release sequence says that `claude plugin validate --strict` runs inside `check`. `runPluginStep` in `tests/tools/gate/steps.mjs` ran `claude plugin validate <target>` without `--strict`. A plugin manifest or a marketplace catalog that the validator only warns about passed the gate, and the warning was found later, on a machine that runs the validator strictly. The round-4 review of area `ha` found it as F1: with a `claude` that exits 1 only under `--strict`, the step recorded no failure.

## What changes

- MODIFIED `process/local-gate`, requirement "Check runs the steps on an export and records counts from reports": the `plugin` step runs `claude plugin validate --strict` once for each plugin folder and once for the marketplace catalog, and a target that exits 1 is a failure. Two scenarios pin it: a manifest that only warns fails the step, and every target is validated strictly.
- `tests/tools/gate/steps.mjs` passes `--strict`. `tests/gate/plugin-step.test.mjs` pins it with a fake `claude` that exits 1 only under `--strict`, and `tests/mutation/table/process-tooling-gate-plugin.mjs` holds the mutation rows M1951 to M1954. They land in the pull request of this change.
- The owner of the change is `openspec/ownership/amend-gate-plugin-strict.json`, narrowed to those three files, with the handoff rows for the paths that `amend-gate-unavailable` and `process-tooling` also list. The prefix guard reads ownership at the base, so the ownership file and the handoff rows land first, in the pull request `chore/ownership-process-tooling-r4-ha`.

## Capabilities

`process/local-gate` (modified).

## Impact

- A manifest or a catalog that the validator warns about fails `plugin` in `check`, so no record covers the tree until the warning is fixed.
- The real tree is not affected: `claude plugin validate --strict plugins/calmer` and `claude plugin validate --strict .` exit 0 at the base of this change.
- Decision D1113.
