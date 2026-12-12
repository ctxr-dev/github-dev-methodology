# Tasks

## 1. Test first

- [x] 1.1 Red tests in `tests/gate/verify-release.test.mjs` for the owner-run coverage rule (a missing, failing or unavailable owner section keeps the step rejected, another unavailable step still fails), for the three clients of `e2e-clients` and `evals`, and for the empty exemption list
- [x] 1.2 Move the sections of `completeRecord` in `tests/gate/verify.test.mjs` to the three clients, and keep its unavailable-step test on `plugin`

## 2. Gate

- [x] 2.1 Add `OWNER_RUN_SECTIONS`, `CLIENTS`, `CLIENTS_EXEMPT` and `CLIENT_SECTIONS` to `tests/tools/gate/verify.mjs`, and make `sectionProblems` cover the two steps and require the clients for a release
- [x] 2.2 Add the mutation rows M1750 to M1758 in `tests/mutation/table/process-tooling-gate-sections.mjs`

## 3. Proof

- [x] 3.1 Run `tests/gate`, the mutation rows with `--only`, the OpenSpec check, the prefix guard and the strict validation of this change

## 4. Round 4, area ha

- [x] 4.1 Require the `tarball` entry and the `skills-exclusion` guard besides every leg in the matrix section of `tests/tools/gate/verify.mjs` (`MATRIX_ENTRIES`, D1114), build every fixture matrix from it, and pin both entries with release records that lack one or both
- [x] 4.2 Add `tests/gate/owner-merge-evidence.test.mjs`: every writer and judge of a release record is on `ownerMerge` and, except the validate-release code, under a gate prefix of `process-tooling`, and every gate prefix matches a tracked file (D1116, D1117)
- [x] 4.3 Add the mutation rows M1955 to M1957 for the matrix entries and M1963 to M1966 for the completeness test in `tests/mutation/table/process-tooling-gate-sections.mjs`
