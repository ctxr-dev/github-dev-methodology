## Why

`npm run check` runs `e2e:clients` and `e2e:live` in a `git archive` export that has no `.git`. There `e2e:live` exits 3 and is recorded as unavailable, and `e2e:clients` stops on `git rev-parse`. A release record refuses an unavailable step, so no tree could ever pass `verify --release`: the owner-run sections `e2e-live` and `e2e-clients` were written for the right tree, but the `check` section of the same record still held the two steps as unavailable. Nothing wrote the `evals` section either, and a release accepted an `e2e-clients` or `evals` section that named one client.

## What changes

- MODIFIED `process/local-gate`, requirement "Verify accepts only a complete record of this tree": a release record accepts `e2e:live` and `e2e:clients` as unavailable in `check` only when the section of the same name is complete. Every other unavailable step still fails a release, and `UNAVAILABLE_ALLOWED` stays empty.
- MODIFIED `process/local-gate`, requirement "The release record is copied from a verified record": the `e2e-clients` and `evals` sections of a release name each of `claude`, `codex` and `omp`, and `CLIENTS_EXEMPT` is empty.
- `tests/tools/gate/verify.mjs` holds `OWNER_RUN_SECTIONS`, `CLIENTS`, `CLIENTS_EXEMPT` and `CLIENT_SECTIONS`, and the checks that use them. `tests/gate/verify-release.test.mjs` pins them, and `tests/mutation/table/process-tooling-gate-sections.mjs` holds the mutation rows M1750 to M1758. They land in the pull request of this change.
- The runners that write the sections change in the pull requests of their own changes: `e2e/clients/run.mjs` in `e2e` and `evals/run.mjs` in `evals`, each with its requirement in the spec of that change. The release runbook changes in `release`.

## Capabilities

`process/local-gate` (modified).

## Impact

- A release record can pass: the export leaves the two owner-run steps unavailable, and the sections that the owner's runs wrote on the clean release tree cover them.
- A release record with an `e2e-clients` or `evals` section that names fewer than three clients fails and names each missing client.
- Decisions D1080 to D1083.
