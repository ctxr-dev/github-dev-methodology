## Purpose

The local gate replaces GitHub Actions for this repository's own pushes and pull requests: one command runs the checks on an exported copy of the committed tree and writes an evidence record, and the pre-push hook and `npm run merge` refuse a tree that no complete record covers.

## ADDED Requirements

### Requirement: The evidence record is keyed by the tree fingerprint

Only `tests/tools/gate/record.mjs` SHALL write `<state>/evidence/<fingerprint>.json`, one section per command that ran on that tree beside `{v, fingerprint, gateDigest, at, node, os, arch}`; it SHALL refuse under `CI` or `GITHUB_ACTIONS`, from inside a test, for a fork head and for a tree that is not clean outside the evidence folder.

**Decisions**: D277, D601, D607

#### Scenario: A clean tree is recorded

- **GIVEN** a clean committed tree
- **WHEN** `npm run check` finishes
- **THEN** `<state>/evidence/<fingerprint>.json` holds a `check` section and the record fields

#### Scenario: A runner never writes a record

- **GIVEN** `CI` or `GITHUB_ACTIONS` is set
- **WHEN** `npm run check` or `record.mjs` runs
- **THEN** it exits 1 and writes no file

#### Scenario: A dirty tree is refused

- **GIVEN** a modified or untracked path outside the evidence folder
- **WHEN** a record is requested
- **THEN** the command exits 1, names the path and writes nothing

#### Scenario: A test never writes a record

- **GIVEN** the process runs inside a test
- **WHEN** a record is requested
- **THEN** the request is refused and nothing is written

### Requirement: The fingerprint covers the tree and ignores evidence

The fingerprint SHALL be the sha256 of the sorted `mode`, `path` and blob-id triples of `git ls-tree -r <commit>` without `evidence/**`, so that committing a record does not move it and the executable bit counts; `gateDigest` SHALL be the sha256 of the same triples under the prefixes of `openspec/ownership/process-tooling.json` plus the `scripts` object of `package.json`.

**Decisions**: D277, D603, D611

#### Scenario: Committing a record keeps the fingerprint

- **GIVEN** a tree with a fingerprint
- **WHEN** a file under the evidence folder is committed
- **THEN** the fingerprint is the same

#### Scenario: The executable bit moves the digests

- **GIVEN** `.githooks/pre-push` is mode 755
- **WHEN** a commit changes only its mode to 644
- **THEN** the fingerprint and the `gateDigest` both change

#### Scenario: A change outside the prefixes keeps the gateDigest

- **GIVEN** a file outside every prefix of `process-tooling.json`
- **WHEN** it is edited and committed
- **THEN** the fingerprint changes and the `gateDigest` does not

### Requirement: Check runs the steps on an export and records counts from reports

`npm run check` SHALL run `unit`, `e2e`, `openspec`, `mutate` and `plugin` in a `git archive` export of `HEAD` after comparing the blob id of every exported file with `git ls-tree`, and SHALL take each count from a report, never from the console; a missing `e2e` or `mutate` script SHALL be recorded `absent` and any other step that cannot run `notRun`.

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

### Requirement: Verify accepts only a complete record of this tree

`verify` SHALL pass only for a record with the recomputed fingerprint, a `node` of 22.22.3 or later and every required section complete (each step or leg present, `total` above 0, `failed` 0, `skipped` 0): `check` for a push and a merge, all five sections for a release, where an `absent` step never counts.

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

### Requirement: The pre-push hook refuses a tree that no record covers

`.githooks/pre-push` SHALL refuse a push of `main`, `feat/v2` or a tag `v*` that no complete record covers, and let every other ref through; a tag SHALL need the release sections, and the hook SHALL take `verify` and the fingerprint code from the base tip, never from the checkout under test.

**Decisions**: D277, D286, D611

#### Scenario: A push of main without a record is refused

- **GIVEN** a commit with no record
- **WHEN** it is pushed to `main`
- **THEN** git refuses the push and `no record covers this tree` is printed

#### Scenario: A WIP branch is free

- **GIVEN** a commit with no record
- **WHEN** it is pushed to `wip/backup`
- **THEN** the push is accepted

#### Scenario: A weakened verify cannot approve its own push

- **GIVEN** a commit that replaces `verify` with a function that always passes
- **WHEN** it is pushed to `main`
- **THEN** the push is refused because `verify` comes from the base tip

### Requirement: Merge is the only agent merge and refuses the owner-merge list

`npm run merge -- <pr>` SHALL end in `gh pr merge --squash --match-head-commit <head>`, and only when the base tip is an ancestor of the head, a record covers the head, the `prefix` guard passes on the diff and the head's `gateDigest` equals the base's; it SHALL exit 4, whatever the setting, for a pull request that touches the `ownerMerge` list of the base tip or changes the `gateDigest`.

**Decisions**: D278, D284, D286, D320, D321, D603

#### Scenario: A pull request on the owner-merge list exits 4

- **GIVEN** a pull request that changes a file under `tests/tools/gate/`
- **WHEN** `npm run merge -- 7` runs
- **THEN** it exits 4, names the file and calls no `gh pr merge`

#### Scenario: A branch behind its base is refused

- **GIVEN** the base tip is not an ancestor of the head
- **WHEN** `npm run merge -- 7` runs
- **THEN** it exits 1 and says to update the branch and run `check` again

#### Scenario: A covered pull request is merged with the head pinned

- **GIVEN** a record covers the head and no guard objects
- **WHEN** `npm run merge -- 7` runs
- **THEN** it calls `gh pr merge 7 --squash --match-head-commit <head>`

### Requirement: The release record is copied from a verified record

`record.mjs --release` SHALL copy the record of the release tree into evidence/release.json only when it holds all five sections, each complete, and SHALL write nothing for a partial, stale or missing record.

**Decisions**: D528, D604

#### Scenario: A verified record is copied byte for byte

- **GIVEN** a record with `check`, `matrix`, `e2e-live`, `e2e-clients` and `evals`, all complete
- **WHEN** `record.mjs --release` runs
- **THEN** evidence/release.json equals that record

#### Scenario: A partial record writes nothing

- **GIVEN** a record with only the `check` section
- **WHEN** `record.mjs --release` runs
- **THEN** it exits 1 and evidence/release.json does not exist

### Requirement: Check outside runs the tests in an offline container fed from stdin

`npm run check:outside` SHALL send `git archive HEAD` on stdin to a container of a digest-pinned Node 22.22.3 image that runs as a named non-root user with `--network none`, `--read-only`, `--tmpfs`, `--pids-limit`, `--memory` and `--memory-swap`, and SHALL refuse an image that only a tag names.

**Decisions**: D277, D602

#### Scenario: The container has no network and bounded resources

- **GIVEN** a committed tree and a pinned image
- **WHEN** `npm run check:outside` runs
- **THEN** `docker run` is called with every one of those options and the archive of `HEAD` on stdin

#### Scenario: A tag-only image is refused

- **GIVEN** an image named by a tag with no digest
- **WHEN** the image is resolved
- **THEN** it fails with `not pinned by digest`
