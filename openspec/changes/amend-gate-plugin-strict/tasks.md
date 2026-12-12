# Tasks

## 1. Test first

- [x] 1.1 Red tests in `tests/gate/plugin-step.test.mjs` with a fake `claude` that exits 1 only under `--strict`: a manifest that only warns fails both targets, every target is validated with `--strict`, a clean manifest passes, a missing `claude` leaves the step unrun

## 2. Gate

- [x] 2.1 Pass `--strict` to `claude plugin validate` in `runPluginStep` of `tests/tools/gate/steps.mjs`
- [x] 2.2 Add the mutation rows M1951 to M1954 in `tests/mutation/table/process-tooling-gate-plugin.mjs`

## 3. Proof

- [x] 3.1 Run `tests/gate/plugin-step.test.mjs` and `tests/gate/steps.test.mjs`, the mutation rows with `--only`, the OpenSpec check, the prefix guard and the strict validation of this change
