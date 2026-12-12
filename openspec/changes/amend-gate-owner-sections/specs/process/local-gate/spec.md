## MODIFIED Requirements

### Requirement: Verify accepts only a complete record of this tree

`verify` SHALL pass only for a record with the recomputed fingerprint, `node` 22.22.3 or later and every required section complete (each step or leg present, `total` above 0, `failed` 0, `skipped` 0): `check` for a push or merge, all five sections for a release, where an `absent` step never counts. An `unavailable` step SHALL NOT fail a push or merge record. It SHALL fail a release record unless it is `e2e:live` or `e2e:clients` with the section of its own name complete.

**Decisions**: D277, D600, D601, D1080

#### Scenario: A stale record is refused

- **GIVEN** a record written for an older tree
- **WHEN** `verify` runs for a newer commit
- **THEN** it fails with `the record is for another tree`

#### Scenario: A skipped test is refused

- **GIVEN** a record where `unit` has `skipped` 1
- **WHEN** `verify` runs
- **THEN** it fails with `unit: 1 skipped`

#### Scenario: A hand-written record with a missing step is refused

- **GIVEN** a record whose `check` section lacks `mutate`
- **WHEN** `verify` runs
- **THEN** it fails with `check: mutate is missing`

#### Scenario: An unavailable step passes a push and fails a release

- **GIVEN** a record where `plugin` is `notRun` with `unavailable: no token`
- **WHEN** `verify` runs for a push, and again for a release
- **THEN** the push passes and the release fails with `plugin: unavailable (no token), and a release needs every step to run`

#### Scenario: An owner-run step is covered by its own section

- **GIVEN** a record where `e2e:live` and `e2e:clients` are `notRun` with `unavailable: needs the real checkout` in `check`, and the sections `e2e-live` and `e2e-clients` are complete
- **WHEN** `verify` runs for a release
- **THEN** `check` raises no problem for the two steps

#### Scenario: A section that is not complete does not cover its step

- **GIVEN** the same record with no `e2e-live` section, and with an `e2e-clients` section that is `unavailable` or has `failed` 1
- **WHEN** `verify` runs for a release
- **THEN** it fails with `e2e:live: unavailable (needs the real checkout), and a release needs every step to run`, and the same line for `e2e:clients`

### Requirement: The release record is copied from a verified record

`record.mjs --release` SHALL copy the record of the release tree into evidence/release.json only when it holds all five sections, each complete, with `e2e-clients` and `evals` naming each of `claude`, `codex` and `omp`, and SHALL write nothing for a partial, stale or missing record. `CLIENTS_EXEMPT` in `tests/tools/gate/verify.mjs` SHALL be empty; a client leaves the rule only through a decision row.

**Decisions**: D528, D604, D1082

#### Scenario: A verified record is copied byte for byte

- **GIVEN** a record with `check`, `matrix`, `e2e-live`, `e2e-clients` and `evals`, all complete
- **WHEN** `record.mjs --release` runs
- **THEN** evidence/release.json equals that record

#### Scenario: A partial record writes nothing

- **GIVEN** a record with only the `check` section
- **WHEN** `record.mjs --release` runs
- **THEN** it exits 1 and evidence/release.json does not exist

#### Scenario: One client is not a release

- **GIVEN** a record whose `e2e-clients` section lists `claude` only and whose `evals` section lists `claude` and `codex`, all else complete
- **WHEN** `verify` runs for a release, as `record.mjs --release` does before it copies
- **THEN** it fails with `e2e-clients: codex is missing`, `e2e-clients: omp is missing` and `evals: omp is missing`

#### Scenario: A push needs no client section

- **GIVEN** a record with only `check` complete
- **WHEN** `verify` runs for a push
- **THEN** it passes

#### Scenario: The exemption list is empty

- **GIVEN** the list `CLIENTS_EXEMPT`
- **WHEN** a test reads it
- **THEN** it is `[]`

## ADDED Requirements

### Requirement: A release matrix names the tarball entry and the skills-exclusion guard

For a release, `verify` SHALL require the `matrix` section to hold, besides every leg, the `tarball` entry and the `skills-exclusion` guard that `check:matrix` writes, each complete, so that a release record never lacks the packed file list that the publish job compares or the guard that the release sequence names.

**Decisions**: D1114

#### Scenario: A matrix without the tarball entry is refused

- **GIVEN** a release record whose `matrix` section holds every leg and `skills-exclusion` but no `tarball` entry
- **WHEN** `verify` runs for a release
- **THEN** it fails with `matrix: tarball is missing`

#### Scenario: A matrix without the skills-exclusion guard is refused

- **GIVEN** a release record whose `matrix` section holds every leg and `tarball` but no `skills-exclusion` entry
- **WHEN** `verify` runs for a release
- **THEN** it fails with `matrix: skills-exclusion is missing`

### Requirement: The owner-merge list and the gate digest cover every writer and judge of a release record

The `ownerMerge` list SHALL name every file that writes a section of the release record or judges it (the record port, `e2e:clients`, `e2e:live`, `evals`, the mutation runner and its library, the release tools and the validate-release code) and every file outside `plugins/` that one of them loads. The gate prefixes of `process-tooling` SHALL name the same files except the validate-release code and what only it loads, so that a change to one of them is merged by the owner and moves the `gateDigest`.

**Decisions**: D1116, D1117, D1183, D1184

#### Scenario: A writer that is not on the owner-merge list fails the completeness test

- **GIVEN** `ownerMerge` without `e2e/clients/record-port.mjs`
- **WHEN** `tests/gate/owner-merge-evidence.test.mjs` runs
- **THEN** it fails and names `e2e/clients/record-port.mjs`

#### Scenario: A gate prefix that matches no tracked file fails the completeness test

- **GIVEN** a gate prefix of `process-tooling` that no tracked file matches, such as a workflow file that does not exist
- **WHEN** `tests/gate/owner-merge-evidence.test.mjs` runs
- **THEN** it fails and names the prefix

#### Scenario: A judge that only an import reaches fails the completeness test

- **GIVEN** `ownerMerge` without the pattern that matches `tests/release/lib/problems.mjs`, which the validate-release code loads through a `GUARD` path
- **WHEN** `tests/gate/owner-merge-evidence.test.mjs` runs
- **THEN** it fails and names `tests/release/lib/problems.mjs`

#### Scenario: A file that a gate entry imports and no gate prefix covers fails the completeness test

- **GIVEN** the gate prefixes of `process-tooling` without `e2e/live`
- **WHEN** `tests/gate/owner-merge-evidence.test.mjs` runs
- **THEN** it fails and names the files of `e2e/live` that `e2e/live/run.mjs` imports

#### Scenario: The files that a judge loads are found from its imports

- **GIVEN** an entry file with a relative `import`, an `export ... from`, a bare `import`, a literal `import()` and a `GUARD` path constant, and an import of a package and of a file under `plugins/`
- **WHEN** the completeness test reads its import closure
- **THEN** it holds the entry and every relative target that exists, and neither the package nor the file under `plugins/`

### Requirement: Commands that write sections of the release record keep each other's sections

A command that writes a section of the release record SHALL read, merge and write the record while it holds an exclusive lock file next to the record, so that commands that write at the same moment keep every section. A writer that cannot take the lock within 10 seconds SHALL fail, name the lock file and write nothing. A lock is never treated as stale: a lock that a killed command left makes the next writer fail until its owner deletes the file.

**Decisions**: D1181

#### Scenario: Five writers at the same moment keep every section

- **GIVEN** five commands that each write another section of one record at the same moment
- **WHEN** they all finish
- **THEN** the record holds all five sections, in each of 20 trials

#### Scenario: A held lock refuses the writer

- **GIVEN** the lock file of the record exists
- **WHEN** a command writes a section
- **THEN** it fails after the wait, the message names the lock file and the record is unchanged

#### Scenario: The lock is released after a write that fails

- **GIVEN** a write that throws inside the lock
- **WHEN** it ends
- **THEN** the lock file is gone

### Requirement: An image skip is excused by test name and file

A skipped test of a packed leg SHALL be excused only when an entry of `tests/tools/gate/image-skips.json` names both its test name and its file, as a node test reporter of the leg reports them, so that a listed name in another file stays counted as a skip.

**Decisions**: D1182

#### Scenario: A listed name in another file is not excused

- **GIVEN** an entry for a test name in one file and a skipped test of that name in another file
- **WHEN** the leg is judged
- **THEN** the skip is counted and not excused

#### Scenario: A listed name in its file is excused

- **GIVEN** an entry for a test name and its file and a skipped test of that name in that file
- **WHEN** the leg is judged
- **THEN** the skip is excused and listed with its reason
