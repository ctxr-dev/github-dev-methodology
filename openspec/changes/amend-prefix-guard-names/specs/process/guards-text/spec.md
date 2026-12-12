## MODIFIED Requirements

### Requirement: A branch stays inside the prefixes of its change

`prefix` SHALL fail on a path in `<base>...HEAD` outside the base-tip prefixes of `openspec/ownership/<id>.json`, `openspec/changes/<id>/`, that file, the base-tip generator outputs and the archive outputs of `<id>` (its dated archive folder, `openspec/receipts/<id>.json`, the main specs of its capabilities), where `<id>` is the change that the branch names. It SHALL load those generators from a copy of the base tip, never from the checkout. A rename counts both paths.

**Decisions**: D646, D664

#### Scenario: An edit outside the prefixes fails
- **GIVEN** the branch `test/w0-a` and an edit of a file that no prefix of `w0-a` covers, or that only a generator added by the branch writes
- **WHEN** `prefix` runs
- **THEN** it fails and names the path and the ownership file

#### Scenario: The change folder and a generator output pass
- **GIVEN** a branch that edits its own change folder and a file that a generator of the base tip writes
- **WHEN** `prefix` runs
- **THEN** it reports nothing

#### Scenario: The archive outputs of the own change pass
- **GIVEN** the branch `chore/skill-surfaces` that adds the dated archive folder, the receipt and the main spec of `skill-surfaces`, and the same three for `contribute-fix-back`
- **WHEN** `prefix` runs
- **THEN** it names only the three paths of `contribute-fix-back`

#### Scenario: The generators come from a copy of the base tip
- **GIVEN** a branch that edits a generator of the checkout and a file that the edited generator would write
- **WHEN** `prefix` runs
- **THEN** the generators that decide the outputs are loaded from a copy of the base tip and never from the checkout, so the file is named as outside the prefixes

#### Scenario: A rename counts both paths
- **GIVEN** a branch that renames a file from a path inside its prefixes to a path outside them, or the other way round
- **WHEN** `prefix` runs
- **THEN** it names the path outside the prefixes, whichever side of the rename it is on

### Requirement: One loader reads the ownership folder

`tests/tools/openspec/lib/ownership.mjs` SHALL be the only parser of `openspec/ownership/*.json`; `disjoint`, `prefix` and the order step of `archive` use it. A change file holds `capabilities`, `prefixes`, `wave` and `needs`; `openspec/ownership/_lists.json` holds `handoff` and `ownerMerge`. A file that is missing, not JSON or malformed is a finding, never a crash. A change that needs itself, or changes whose `needs` form a cycle, are a finding that names the loop.

**Decisions**: D590, D646, D1090

#### Scenario: A malformed file is a finding
- **GIVEN** an ownership file that is not valid JSON
- **WHEN** `disjoint` runs
- **THEN** it returns a finding that names the file and does not throw

#### Scenario: A prefix is a plain path
- **GIVEN** an ownership file with the prefix `core/*.mjs`, a prefix that starts with `/` or a prefix that holds `..`
- **WHEN** the folder is loaded
- **THEN** the load fails and names the file and the prefix

#### Scenario: A change that needs itself is a finding
- **GIVEN** an ownership file whose `needs` lists its own change
- **WHEN** the folder is loaded
- **THEN** the load fails and names the file and says that the change needs itself

#### Scenario: A cycle of needs is a finding that names the loop
- **GIVEN** changes `alpha`, `beta` and `gamma` whose `needs` form the loop alpha, beta, gamma, alpha, and a change `delta` that needs `alpha`
- **WHEN** the folder is loaded
- **THEN** the load fails and names the loop `alpha -> beta -> gamma -> alpha` and does not name `delta`

### Requirement: Prefixes of two changes do not overlap

`disjoint` SHALL fail on two changes whose prefixes are the same path or one inside the other, unless `openspec/ownership/_lists.json` has a `handoff` entry `{path, from, to, after}` for that path and pair and `to` needs `after`, directly or through other changes, so that `after` is archived before `to` edits the path. A shared string prefix that is no path prefix is no overlap. It SHALL fail on an `ownerMerge` entry that matches no file, option by option.

**Decisions**: D590, D646, D1088

#### Scenario: A file inside another change's folder fails
- **GIVEN** change `alpha` lists a folder and change `beta` lists a file inside it, and no handoff names that file
- **WHEN** `disjoint` runs
- **THEN** it fails and names both prefixes and the overlapping path

#### Scenario: A handoff whose receiver does not wait fails
- **GIVEN** a handoff entry for that file from `alpha` to `beta` with `after` set to `alpha`, and `beta` does not need `alpha`
- **WHEN** `disjoint` runs
- **THEN** it fails and says that `beta` does not need `alpha`

#### Scenario: An owner-merge entry that names no file fails
- **GIVEN** an `ownerMerge` entry `assets/contracts/clients.json` and no file of that name, or a brace entry whose second option names no file
- **WHEN** `disjoint` runs
- **THEN** it fails and names the entry, and the option when the entry is a brace group
- **AND** a file under `node_modules` or `.git` does not satisfy an entry

### Requirement: Every requirement cites decisions and every scenario has Given, When and Then

`delta-lint` SHALL fail on an ADDED or MODIFIED requirement with no `**Decisions**:` line that holds an ID, with no scenario, or with a scenario that lacks `**GIVEN**`, `**WHEN**` or `**THEN**`, which OpenSpec does not check. Lines inside code fences are not read. `ledger` SHALL fail on a requirement over 500 characters without its Decisions line.

**Decisions**: D259, D596, D1087

#### Scenario: A requirement without a Decisions line fails
- **GIVEN** an ADDED requirement with no Decisions line
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the requirement

#### Scenario: A scenario without Then fails
- **GIVEN** a scenario with a Given and a When and no Then
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the scenario and the missing word

#### Scenario: A requirement of 501 characters fails and the Decisions line does not count
- **GIVEN** a requirement whose text, up to its first scenario and without the Decisions line, is 501 characters, and another of 500 characters with a long Decisions line
- **WHEN** `ledger` runs
- **THEN** it fails on the first and names its file, line and length, and passes the second
- **AND** the scenarios of a requirement do not count
