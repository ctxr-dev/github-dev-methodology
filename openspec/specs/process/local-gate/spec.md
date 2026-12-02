# process/local-gate Specification

## Purpose
The local gate replaces GitHub Actions for this repository's own pushes and pull requests: one command runs the checks on an exported copy of the committed tree and writes an evidence record, and the pre-push hook and `npm run merge` refuse a tree that no complete record covers.

## Requirements

### Requirement: The evidence record is keyed by the tree fingerprint

Only `tests/tools/gate/record.mjs` SHALL write `<state>/evidence/<fingerprint>.json`, one section per command that ran on that tree beside `{v, fingerprint, gateDigest, at, node, os, arch}`; it SHALL refuse under `CI` or `GITHUB_ACTIONS`, from inside a test and for a tree that is not clean outside evidence/release.json. `npm run check` SHALL also refuse to start, after those refusals, while `bootstrap:check` fails, print its problems and run no step.

**Decisions**: D277, D472, D601, D607

#### Scenario: A clean tree is recorded

- **GIVEN** a clean committed tree
- **WHEN** `npm run check` finishes
- **THEN** `<state>/evidence/<fingerprint>.json` holds a `check` section and the record fields

#### Scenario: A runner never writes a record

- **GIVEN** `CI` or `GITHUB_ACTIONS` is set
- **WHEN** `npm run check` or `tests/tools/gate/record.mjs` runs
- **THEN** it exits 1 and writes no file

#### Scenario: A dirty tree is refused

- **GIVEN** a modified or untracked path other than evidence/release.json
- **WHEN** a record is requested
- **THEN** the command exits 1, names the path and writes nothing

#### Scenario: The release record may differ

- **GIVEN** evidence/release.json is modified or untracked and no other path differs
- **WHEN** a record is requested
- **THEN** the record is written

#### Scenario: Another file under the evidence folder is refused

- **GIVEN** an untracked file in the evidence folder other than evidence/release.json
- **WHEN** a record is requested
- **THEN** the command exits 1, names the file and writes nothing

#### Scenario: A test never writes a record

- **GIVEN** the process runs inside a test
- **WHEN** a record is requested
- **THEN** the request is refused and nothing is written

#### Scenario: A failing bootstrap check is refused

- **GIVEN** `bootstrap:check` reports a problem, such as a login token in either token read
- **WHEN** `npm run check` runs
- **THEN** it exits 1, prints each problem, runs no step and writes no file

#### Scenario: A runner is refused before any token read

- **GIVEN** `CI` is set
- **WHEN** `npm run check` runs
- **THEN** it exits 1 with the runner refusal and `gh` is never called

### Requirement: The fingerprint covers the tree and ignores evidence

The fingerprint SHALL be the sha256 of the sorted `mode`, `path` and blob-id triples of `git ls-tree -r <commit>` without evidence/release.json, so that committing the release record does not move it and the executable bit counts; `gateDigest` SHALL be the sha256 of the same triples under the prefixes of `openspec/ownership/process-tooling.json` plus the `scripts` object of `package.json`.

**Decisions**: D277, D603, D611

#### Scenario: Committing the release record keeps the fingerprint

- **GIVEN** a tree with a fingerprint
- **WHEN** evidence/release.json is committed
- **THEN** the fingerprint is the same

#### Scenario: Another evidence file moves the fingerprint

- **GIVEN** a tree with a fingerprint
- **WHEN** a file in the evidence folder other than evidence/release.json is committed
- **THEN** the fingerprint changes

#### Scenario: The executable bit moves the digests

- **GIVEN** `.githooks/pre-push` is mode 755
- **WHEN** a commit changes only its mode to 644
- **THEN** the fingerprint and the `gateDigest` both change

#### Scenario: A change outside the prefixes keeps the gateDigest

- **GIVEN** a file outside every prefix of `openspec/ownership/process-tooling.json`
- **WHEN** it is edited and committed
- **THEN** the fingerprint changes and the `gateDigest` does not

### Requirement: Check runs the steps on an export and records counts from reports

`npm run check` SHALL run `unit`, `e2e`, `openspec`, `mutate`, `e2e:clients`, `e2e:live` and `plugin` in a `git archive` export of `HEAD` after comparing every exported file's blob id with `git ls-tree`, and SHALL take each count from a report, never the console, except `e2e:clients` and `e2e:live`, which report by exit code (0 pass, 3 `notRun` as `unavailable: <first output line>`, else fail); a missing `e2e` or `mutate` script SHALL be `absent`, any other step that cannot run `notRun`.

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

`verify` SHALL pass only for a record with the recomputed fingerprint, a `node` of 22.22.3 or later and every required section complete (each step or leg present, `total` above 0, `failed` 0, `skipped` 0): `check` for a push or merge, all five sections for a release, where an `absent` step never counts; an `unavailable` step SHALL NOT fail a push or merge record and SHALL fail a release record unless named in `UNAVAILABLE_ALLOWED` in `tests/tools/gate/verify.mjs`, a list that SHALL be empty.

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

### Requirement: The pre-push hook refuses a tree that no record covers

`.githooks/pre-push` SHALL refuse a push of `main`, `feat/v2` or a tag `v*` that no complete record covers, and let every other ref through; a tag SHALL need the release sections. Every decision SHALL come from a copy of the gate tooling taken out of the base tip: the remote tip of the pushed ref, or `origin/main` fetched anew for a new ref. With no such tooling, a gated ref SHALL be refused and any other ref let through. The launcher closure is a stated limit (see the merge requirement).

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

#### Scenario: A weakened hook cannot approve its own push

- **GIVEN** a commit that empties the list of gated refs in the hook logic
- **WHEN** it is pushed to `main`
- **THEN** the push is refused because the hook logic comes from the base tip

#### Scenario: The tooling comes from the remote tip of the pushed ref

- **GIVEN** `feat/v2` exists on the remote, `main` holds a `verify` that always passes, and a commit with no record is on `feat/v2`
- **WHEN** it is pushed to `feat/v2`
- **THEN** the push is refused because the tooling comes from the remote tip of `feat/v2`

#### Scenario: A new ref takes the tooling from origin/main

- **GIVEN** a ref that is not on the remote and a commit that replaces `verify` with a function that always passes
- **WHEN** it is pushed to `feat/v2`
- **THEN** the push is refused because the tooling comes from `origin/main`

#### Scenario: A base tip without gate tooling refuses a gated ref

- **GIVEN** a base tip without `openspec/ownership/process-tooling.json`
- **WHEN** a commit is pushed to `main`
- **THEN** the push is refused and `no gate tooling` is printed

#### Scenario: A base tip without gate tooling lets a WIP branch through

- **GIVEN** a base tip without `openspec/ownership/process-tooling.json`
- **WHEN** a commit is pushed to `wip/backup`
- **THEN** the push is accepted

### Requirement: Merge is the only agent merge and refuses the owner-merge list

`npm run merge -- <pr>` SHALL decide from the base tip's gate tooling and end in `gh pr merge --squash --match-head-commit <head>` only when the base tip is an ancestor of the head, a record covers the head and the `prefix` guard passes; it SHALL exit 4, whatever the setting, for a fork pull request, one that touches the `ownerMerge` list or one whose `gateDigest` differs from the base's. A branch that edits the launcher closure can approve itself: run it from a checkout of the base branch.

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

#### Scenario: A pull request from a fork exits 4

- **GIVEN** `gh pr view` reports `isCrossRepository` as true, or reports no value for it
- **WHEN** `npm run merge -- 7` runs
- **THEN** it exits 4 and calls no `gh pr merge`

#### Scenario: A weakened merge cannot approve itself

- **GIVEN** a pull request that removes the `gateDigest` comparison from the merge logic
- **WHEN** `npm run merge -- 7` runs
- **THEN** it exits 4 because the merge logic comes from the base tip

#### Scenario: A branch that edits the launcher closure can approve itself from its own checkout

- **GIVEN** a branch that edits one of `merge`, `pre-push`, `base-tooling`, `cli`, `errors`, `fingerprint`, `git`, `gated-refs` or `push-lines` under `tests/tools/gate/`, `.githooks/pre-push` or the `merge` script of `package.json`
- **WHEN** `npm run merge -- <pr>` or the pre-push hook runs from that branch's own checkout
- **THEN** the edited launcher can approve its own change, and the control is to run `npm run merge -- <pr>` from a checkout of the base branch and the server-side barrier

#### Scenario: A double star matches every character of a path

- **GIVEN** the `ownerMerge` list holds `.githooks/**` and a changed path under `.githooks/` has a line terminator in its name
- **WHEN** `npm run merge -- 7` runs
- **THEN** it exits 4 and names the path

#### Scenario: A double star folder matches no folder

- **GIVEN** the `ownerMerge` list holds `tests/**/x.mjs` and the pull request changes the file x.mjs directly under `tests/`
- **WHEN** `npm run merge -- 7` runs
- **THEN** it exits 4 and names the file

#### Scenario: A list with nested braces is refused

- **GIVEN** an `ownerMerge` entry that holds a brace group inside a brace group
- **WHEN** `npm run merge -- 7` runs
- **THEN** it exits 4, names the entry and calls no `gh pr merge`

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

`npm run check:outside` SHALL send `git archive HEAD` on stdin to a container of a digest-pinned Node 22 image that carries `git` and `ps`, run as a named non-root user with `--network none`, `--read-only`, `--tmpfs /tmp:exec`, `--pids-limit`, `--memory`, `--memory-swap` and `--test-concurrency=2`, and SHALL refuse an image that only a tag names.

**Decisions**: D277, D602

#### Scenario: The container has no network and bounded resources

- **GIVEN** a committed tree and a pinned image
- **WHEN** `npm run check:outside` runs
- **THEN** `docker run` is called with every one of those options and the archive of `HEAD` on stdin

#### Scenario: The tests can run executables from the temp folder

- **GIVEN** the tests create executable files under `/tmp`
- **WHEN** `npm run check:outside` runs
- **THEN** the `/tmp` tmpfs carries the `exec` option and the command runs `node --test` with `--test-concurrency=2`

#### Scenario: The image carries git and ps

- **GIVEN** the image of `tests/tools/gate/images.json` named by the `outside` key
- **WHEN** it is resolved
- **THEN** it is the non-slim Node 22 image by digest, and its Node version is recorded next to it

#### Scenario: A tag-only image is refused

- **GIVEN** an image named by a tag with no digest
- **WHEN** the image is resolved
- **THEN** it fails with `not pinned by digest`
