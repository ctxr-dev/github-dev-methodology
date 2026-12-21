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

## 5. Round 5, area ha

- [x] 5.1 Make `tests/gate/owner-merge-evidence.test.mjs` read the import closure of every entry (relative `import`, `export ... from`, bare `import`, literal `import()` and `GUARD` paths, stopping at `plugins/`) and fail for a file of it that `ownerMerge` or, except for the validate-release code and what only it loads, the gate prefixes of `process-tooling` do not cover (D1183, D1184)
- [x] 5.2 Add the mutation rows M2346 to M2351 in `tests/mutation/table/process-tooling-gate-sections.mjs`, one per list entry that the closure added
- [x] 5.3 Add the requirements for the lock of the record write and for the file match of an image skip, which `tests/tools/gate/record-lock.mjs`, `tests/tools/gate/skip-reporter.mjs` and `tests/tools/gate/image-skips.mjs` implement (D1181, D1182)

## 6. Round 6, area ha

- [x] 6.1 Compare the `gateDigest` of a record with the digest that `verify` is given for the tree, fail closed without one, and pass it from `check`, `record --release`, the verdict that `merge` and the pre-push hook read, and `integrity.mjs --record` (D1276)
- [x] 6.2 Name `tests/helpers/fake-gh` by a directory pattern in `ownerMerge`, name the files of it that no feature change owns in the gate prefixes of `process-tooling` with a handoff for each, and pin both with `tests/gate/owner-merge-fake-gh.test.mjs` (D1277)
- [x] 6.3 State in `docs/dev/openspec.md` what the gate cannot stop: a record written by hand, `GATE_ACCOUNT_HOME`, `git push --no-verify`, a `core.hooksPath` override, a `feat/v2` that the server does not check and the handlers that only `ownerMerge` covers (D1278)
- [x] 6.4 Add the mutation rows M2940 to M2949 in `tests/mutation/table/process-tooling.mjs`, and turn off tag signing in the git helper of the gate tests (low finding L2 of area ha)
- [x] 6.5 Give an offline step a git config and a config folder of its own, remove the temporary file of a killed writer under the lock of the record write, and state the limits of the record on the page for outside pull requests, with the mutation rows M2950 to M2953 in `tests/mutation/table/process-tooling-gate-state.mjs` (D1278, D1279, low findings L1 and L2 of area ha)

## 7. Round 7, area ha

- [x] 7.1 Add `CHANGELOG.md`, `evals/BARS.md`, `tests/fixtures/copy/approved.md`, `tests/fixtures/docs/**` and `tests/mutation/table/**` to `ownerMerge`, test through `merge.mjs` that a change to each of them is merged by the owner, and walk the literal reads of every judge in `tests/gate/owner-merge-data.test.mjs` so that a data file that a judge loads cannot be off the list; the closure helpers move to `tests/gate/judge-closure.mjs` (D1325, D1326)
- [x] 7.2 Add the mutation rows M3231 to M3239 in `tests/mutation/table/process-tooling-gate-state.mjs`
