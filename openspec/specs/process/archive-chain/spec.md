# process/archive-chain Specification

## Purpose
The guarded archive script is the only way a change reaches the main specs. It refuses what it cannot archive, runs the guards first, re-reads the result, undoes a failed archive and writes a receipt. The `receipts` and `fingerprint` guards keep the chain of main-spec digests unbroken and stop a stale delta from overwriting an earlier edit.

## Requirements

### Requirement: The guarded script is the only archive path

A change SHALL be archived only by `node tests/tools/openspec/cli.mjs archive <change>`. The script runs `openspec archive <change> --yes` and never passes `--skip-specs` or `--no-validate`. It takes exactly one change name and exits 64 with a usage line for anything else.

**Decisions**: D261, D266, D268

#### Scenario: The only archive call is plain

- **GIVEN** a clean active change and an OpenSpec binary that logs its calls
- **WHEN** the script archives the change
- **THEN** the log holds one `archive <change> --yes` call and no `--skip-specs` or `--no-validate`

#### Scenario: A wrong argument list is a usage error

- **GIVEN** no argument, two arguments or an option
- **WHEN** the script runs
- **THEN** it prints `usage: node tests/tools/openspec/cli.mjs archive <change>`, exits 64 and calls no OpenSpec command

### Requirement: The script refuses a change it cannot archive

Before any other check the script SHALL refuse a name that is not kebab-case, a change that is not active, and a change that already has an archived folder or a receipt. It SHALL also refuse when the locked OpenSpec binary is missing, naming `npm run dev:bootstrap`, or does not run.

**Decisions**: D261, D266

#### Scenario: Archiving twice is refused

- **GIVEN** `alpha` is archived and has a receipt
- **WHEN** the script archives `alpha` again
- **THEN** it exits 1 with `change alpha is already archived` and changes no file

#### Scenario: A missing binary is refused

- **GIVEN** the locked OpenSpec binary is not installed
- **WHEN** the script archives an active change
- **THEN** it exits 1 and names `npm run dev:bootstrap`, and no check is skipped

### Requirement: The checks run together before OpenSpec archives

The script SHALL run the clean-tree check, the task check, the guards `delta-lint`, `fingerprint` (while its file exists), `disjoint`, `refs` and `ledger`, the `receipts` guard, the order check and `openspec validate <change> --strict --type change`, in that order, and report every failure. Any failure means `openspec archive` is not called. A missing guard file or a guard that throws is a failure.

**Decisions**: D261, D266, D282

#### Scenario: Every failure is reported at once

- **GIVEN** a change with an unchecked task and a `refs` guard that fails
- **WHEN** the script archives it
- **THEN** it exits 1, prints both failures and does not call `openspec archive`

#### Scenario: A missing guard file is a failure

- **GIVEN** the file of the `ledger` guard is missing
- **WHEN** the script archives a clean change
- **THEN** it exits 1 with a failure that names `ledger` and does not call `openspec archive`

#### Scenario: The fingerprint guard runs while its file exists

- **GIVEN** the file of the `fingerprint` guard exists and the guard fails
- **WHEN** the script archives the change
- **THEN** it exits 1 with the failure of `fingerprint`, and with the file removed the same change is archived

### Requirement: A dirty openspec tree refuses the archive

The script SHALL refuse when `git status --porcelain --untracked-files=all -- openspec` lists any path, so that a failed archive can be undone by restoring `openspec/` to HEAD without losing work. A change outside `openspec/` does not matter.

**Decisions**: D261, D266

#### Scenario: An untracked file under openspec refuses

- **GIVEN** a new file under `openspec/` that is not committed
- **WHEN** the script archives a clean change
- **THEN** it exits 1, names the file and does not call `openspec archive`

#### Scenario: A change outside openspec does not refuse

- **GIVEN** an edited `README.md` that is not committed
- **WHEN** the script archives a clean change
- **THEN** the change is archived

### Requirement: Unchecked tasks refuse the archive

The script SHALL refuse a change whose tasks.md has a task with a checkbox other than `[x]` or `[X]`, in any list form (`-`, `*`, `+`, `1.`), and SHALL name the first one. A change without a tasks.md is not refused.

**Decisions**: D261, D266

#### Scenario: An open task is named

- **GIVEN** a tasks.md with `- [x] 1.1 done` and `- [ ] 1.2 still open`
- **WHEN** the script archives the change
- **THEN** it exits 1 with `1 unchecked task in tasks.md, the first is "1.2 still open"`

#### Scenario: Checked tasks and a missing tasks.md pass

- **GIVEN** a change whose tasks are all `[x]` and a change with no tasks.md
- **WHEN** the script archives each of them
- **THEN** neither is refused for its tasks

### Requirement: A change archives after the changes it needs

The script SHALL refuse a change when a change in the `needs` list of its `openspec/ownership/<change>.json` is still active, and when that file is missing or invalid, because the order then cannot be checked.

**Decisions**: D266, D324

#### Scenario: A needed change that is still active

- **GIVEN** `beta` needs `alpha` and `alpha` is still active
- **WHEN** the script archives `beta`
- **THEN** it exits 1 with `alpha is in the needs list of beta and is still active, archive it first`

#### Scenario: A needed change that is archived

- **GIVEN** `beta` needs `alpha` and `alpha` is archived
- **WHEN** the script archives `beta`
- **THEN** `beta` is archived

#### Scenario: A missing ownership file refuses

- **GIVEN** `beta` has no ownership file
- **WHEN** the script archives `beta`
- **THEN** it exits 1 and says that the ownership file is missing

### Requirement: The main specs are re-read after the archive

After `openspec archive` the script SHALL read the main spec of each capability in the delta and require every ADDED and MODIFIED requirement block, from its header to its last non-blank line, to be byte-identical to the delta block and every REMOVED requirement to be absent. When that holds, it SHALL run `openspec validate <capability> --strict --type spec` for each capability of the delta and require exit 0.

**Decisions**: D261, D266

#### Scenario: A skipped spec update is caught

- **GIVEN** OpenSpec exits 0 and leaves the main spec without the ADDED requirement
- **WHEN** the script re-reads the main spec
- **THEN** it exits 1 with `the ADDED requirement "Alpha" is not in the main spec` and writes no receipt

#### Scenario: A block that differs from the delta is caught

- **GIVEN** OpenSpec writes a MODIFIED block whose text differs from the delta
- **WHEN** the script re-reads the main spec
- **THEN** it exits 1 with `the MODIFIED requirement "Alpha" differs from the delta`

#### Scenario: A REMOVED requirement that stays is caught

- **GIVEN** OpenSpec leaves a REMOVED requirement in the main spec
- **WHEN** the script re-reads the main spec
- **THEN** it exits 1 with `the REMOVED requirement "Alpha" is still in the main spec`

#### Scenario: A merged spec that the strict validation rejects is caught

- **GIVEN** OpenSpec merges a delta into a main spec and `openspec validate process/alpha --strict --type spec` exits 1, for example because a requirement text is longer than 500 characters
- **WHEN** the script validates the merged spec
- **THEN** it exits 1 with `openspec validate process/alpha --strict --type spec failed (exit 1)`, restores `openspec/` and writes no receipt

#### Scenario: A failed re-read skips the validation

- **GIVEN** the re-read of a capability finds a block that differs from the delta
- **WHEN** the script reports the failure
- **THEN** it runs no `openspec validate` on a merged spec

### Requirement: A failed archive leaves openspec as it was

When a step after `openspec archive` fails, the script SHALL run `git restore --source=HEAD --staged --worktree` and `git clean -fd`, both limited to `openspec/`, and exit 1, so that the change is active again and no receipt exists. If the restore fails, the message says to restore `openspec/` by hand.

**Decisions**: D261, D266

#### Scenario: OpenSpec fails after it moved the folder

- **GIVEN** OpenSpec moves the change folder and then exits 1
- **WHEN** the script handles the failure
- **THEN** `git status --porcelain -- openspec` is empty, the change is active and it has no receipt

#### Scenario: A failed restore says so

- **GIVEN** the git restore fails
- **WHEN** the script handles an archive failure
- **THEN** the message ends with `restore openspec/ by hand`

### Requirement: Each archive writes a receipt

On success the script SHALL write `openspec/receipts/<change>.json` as two-space JSON with a final newline and the keys `change`, `openspec` (the version that archived it), `time` (ISO UTC), `delta`, `base` (only while the change has a base.json), `checks` (the names of the checks that ran, then `specs`), `before` and `after`.

**Decisions**: D261, D266

#### Scenario: A first archive records an empty before

- **GIVEN** a tree with no main spec
- **WHEN** the script archives `alpha`, which creates `process/alpha`
- **THEN** the receipt has `before` as `{}` and `after` holds the sha256 of the new `process/alpha` spec file

### Requirement: A receipt holds the digests of the files it covers

`delta` SHALL be the sha256 of the lines `<sha256 of file>  <capability>/spec.md` of the delta files of the change, sorted by path. `base` SHALL be the sha256 of base.json. `before` and `after` SHALL hold the sha256 of each main spec file that the archive created, changed or removed, keyed `specs/<capability>/spec.md`.

**Decisions**: D261, D266

#### Scenario: Only the files the archive touched are listed

- **GIVEN** main specs for `process/alpha` and `process/beta` and a change that modifies only `process/alpha`
- **WHEN** the script archives it
- **THEN** `before` and `after` list the spec file of `process/alpha` and not that of `process/beta`

### Requirement: The receipts guard fails on a missing or altered receipt

The `receipts` guard SHALL fail on an archived change with no receipt, a receipt with no archived change, a change archived twice, a receipt that is not valid JSON or has a wrong shape, and a receipt whose `delta` or `base` differs from the archived files. Receipts are the only digest store.

**Decisions**: D261, D266

#### Scenario: A missing receipt fails

- **GIVEN** an archived change folder and no receipt file
- **WHEN** the `receipts` guard runs
- **THEN** it fails and names the change

#### Scenario: An archived delta edited later fails

- **GIVEN** a receipt and an archived delta file that was edited after the archive
- **WHEN** the `receipts` guard runs
- **THEN** it fails because the `delta` digest differs from the archived files

### Requirement: The receipts guard fails on a broken chain

The `receipts` guard SHALL order the receipts by `time`, then by change name, and fail when the `before` of a receipt differs from what the earlier receipts left, and when a current main spec file has a digest that no receipt holds as its `after`, or a file that a receipt holds is missing. A hand edit, a `/opsx:sync` write or an archive by any other path is caught.

**Decisions**: D261, D266, D268

#### Scenario: A hand edit of a main spec is caught

- **GIVEN** an archived `process/alpha` and a hand edit of its main spec
- **WHEN** the `receipts` guard runs
- **THEN** it fails and names the file whose digest no receipt holds

#### Scenario: A receipt removed from the middle breaks the chain

- **GIVEN** three receipts that touch one spec file and the second one is deleted
- **WHEN** the `receipts` guard runs
- **THEN** it fails because the `before` of the third receipt does not match what the first left

#### Scenario: The first receipt starts the chain

- **GIVEN** `process-tooling` is the first archive and creates the `process/*` specs
- **WHEN** the `receipts` guard runs
- **THEN** it passes only if the `before` of that receipt is empty and its `after` holds the digest of every `process/*` spec file

### Requirement: The fingerprint guard fails on a stale base

The `fingerprint` guard SHALL fail on a MODIFIED, REMOVED or RENAMED (FROM) target that is not in the current main spec, that has no entry in the base.json of the change, or whose block now has another sha256 than that file records. The base.json of a change maps capability to requirement name to the sha256 of the block from its header to its last non-blank line.

**Decisions**: D261, D431

#### Scenario: The second change to archive no longer overwrites the first

- **GIVEN** `amend-alpha-1` and `amend-alpha-2` both modify `Alpha` from one base and `amend-alpha-1` is archived
- **WHEN** the script archives `amend-alpha-2`
- **THEN** it exits 1 with `changed in the main spec after base.json recorded it` and the main spec keeps the text of `amend-alpha-1`

#### Scenario: The disjoint guard does not stop the stale base

- **GIVEN** `amend-alpha-2` was written before `amend-alpha-1` was archived and only `amend-alpha-2` is active
- **WHEN** the `disjoint` guard runs
- **THEN** it passes, and only the `fingerprint` guard stops the archive

#### Scenario: A target that is not in the main spec fails

- **GIVEN** a MODIFIED requirement that no main spec holds
- **WHEN** the `fingerprint` guard runs
- **THEN** it fails with `is not in the current main spec (a change modifies only archived requirements)`

#### Scenario: A change that only adds needs no base.json

- **GIVEN** a change with only ADDED requirements and no base.json
- **WHEN** the `fingerprint` guard runs
- **THEN** it passes

### Requirement: The base command records base.json

`node tests/tools/openspec/cli.mjs base <change>` SHALL write `openspec/changes/<change>/base.json` from the current main specs, with sorted keys, two-space indent and a final newline, and SHALL write no file for a change with no target. Running it again records the current digests.

**Decisions**: D261, D431

#### Scenario: The digests are recorded

- **GIVEN** a change that modifies `Alpha` and a main spec that holds `Alpha`
- **WHEN** `base <change>` runs
- **THEN** it prints `wrote openspec/changes/<change>/base.json` and the file holds the sha256 of the `Alpha` block

#### Scenario: A change with no target writes nothing

- **GIVEN** a change with only ADDED requirements
- **WHEN** `base <change>` runs
- **THEN** it writes no base.json and exits 0

### Requirement: The script reports its result with an exit code

On success the script SHALL print `archived <change> as <folder>` and the receipt path and exit 0. On a refusal it SHALL print `archive refused: <change>` and one `- <failure>` line per failure to stderr and exit 1.

**Decisions**: D261, D266

#### Scenario: A successful archive says where it went

- **GIVEN** a clean active change `alpha`
- **WHEN** the script archives it
- **THEN** it prints `archived alpha as <date>-alpha` and `receipt openspec/receipts/alpha.json` and exits 0
