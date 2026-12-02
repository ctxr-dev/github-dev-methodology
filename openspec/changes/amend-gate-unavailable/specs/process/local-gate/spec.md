## MODIFIED Requirements

### Requirement: Check runs the steps on an export and records counts from reports

`npm run check` SHALL run `unit`, `e2e`, `openspec`, `mutate`, `e2e:clients`, `e2e:live` and `plugin` in a `git archive` export of `HEAD` after comparing the blob id of every exported file with `git ls-tree`, and SHALL take each count from a report, never from the console, except for `e2e:clients` and `e2e:live`, which report through their exit code: 0 SHALL be a pass, 3 SHALL be recorded as `{name, notRun: "unavailable: <reason>"}` with the first line of the output as the reason, and any other non-zero code SHALL be a failure; a missing `e2e` or `mutate` script SHALL be recorded `absent` and any other step that cannot run `notRun`.

**Decisions**: D277, D600

#### Scenario: An export that differs from the tree is refused

- **GIVEN** `.gitattributes` marks a tracked file `export-ignore`
- **WHEN** `npm run check` runs
- **THEN** it exits 1, names the file and runs no step

#### Scenario: A missing e2e script is absent

- **GIVEN** `package.json` has no `e2e` script
- **WHEN** `npm run check` runs
- **THEN** the record lists `e2e` as `absent` and `verify` accepts it for a push

#### Scenario: A step that cannot run leaves a partial record

- **GIVEN** `claude` is not installed
- **WHEN** `npm run check` runs
- **THEN** `plugin` is recorded `notRun`, the command exits 1 and `verify` refuses the record

#### Scenario: A runner that exits 3 is unavailable

- **GIVEN** the `e2e:live` script exits 3 and prints `no token` first
- **WHEN** `npm run check` runs
- **THEN** the record lists `e2e:live` as `notRun` with `unavailable: no token`, the output says `e2e:live: unavailable (no token)` and the command exits 0

#### Scenario: A runner that fails is a failure

- **GIVEN** the `e2e:clients` script exits 1
- **WHEN** `npm run check` runs
- **THEN** the record lists `e2e:clients` with `failed` 1 and the command exits 1

### Requirement: Verify accepts only a complete record of this tree

`verify` SHALL pass only for a record with the recomputed fingerprint, a `node` of 22.22.3 or later and every required section complete (each step or leg present, `total` above 0, `failed` 0, `skipped` 0): `check` for a push and a merge, all five sections for a release, where an `absent` step never counts; an `unavailable` step SHALL NOT fail a push or a merge record, and SHALL fail a release record unless its name is on `UNAVAILABLE_ALLOWED` in `tests/tools/gate/verify.mjs`, a list that SHALL be empty.

**Decisions**: D277, D600, D601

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

- **GIVEN** a record where `e2e:live` is `notRun` with `unavailable: no token`
- **WHEN** `verify` runs for a push, and again for a release
- **THEN** the push passes and the release fails with `e2e:live: unavailable (no token), and a release needs every step to run`
