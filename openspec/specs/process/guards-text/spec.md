# process/guards-text Specification

## Purpose
Text guards that fail on what OpenSpec accepts and then drops or lets drift: delta text that archive silently loses, overlapping ownership, branches outside their path prefixes, paths that do not exist, ledger citations that do not match, and, once, a plan that no requirement covers.

## Requirements

### Requirement: One loader reads the ownership folder

`tests/tools/openspec/lib/ownership.mjs` SHALL be the only parser of `openspec/ownership/*.json`; `disjoint`, `prefix` and the order step of `archive` use it. A change file holds `capabilities`, `prefixes`, `wave` and `needs`; `openspec/ownership/_lists.json` holds `handoff` and `ownerMerge`. A file that is missing, not JSON or malformed is a finding, never a crash.

**Decisions**: D590, D646

#### Scenario: A malformed file is a finding
- **GIVEN** an ownership file that is not valid JSON
- **WHEN** `disjoint` runs
- **THEN** it returns a finding that names the file and does not throw

#### Scenario: A prefix is a plain path
- **GIVEN** an ownership file with the prefix `core/*.mjs`, a prefix that starts with `/` or a prefix that holds `..`
- **WHEN** the folder is loaded
- **THEN** the load fails and names the file and the prefix

### Requirement: Every text guard reports findings and never skips

Each guard in `tests/tools/openspec/guards/` SHALL export `name` and `async check({root, ...})`, which returns a list of findings that is empty only when the check passed. A guard SHALL NOT skip: a missing folder, an unreadable file, a bad base or a missing tool binary is a finding. A guard of the whole tree ignores the `change` option that `archive` passes.

**Decisions**: D259, D590

#### Scenario: A missing folder fails
- **GIVEN** a tree without the ownership folder
- **WHEN** `disjoint` runs
- **THEN** it returns a finding that names the folder

#### Scenario: A whole-tree guard ignores the change
- **GIVEN** an overlap between two other changes
- **WHEN** `disjoint` runs with `change` set to a third change
- **THEN** it still fails on the overlap

### Requirement: A delta has no text that archive drops

`delta-lint` SHALL fail on text above the first `##` of a delta, on a `##` section other than ADDED, MODIFIED, REMOVED, RENAMED or Purpose, and on text between a section header and its first requirement, because `openspec archive` drops such text without a word. A REMOVED section MAY list names as bullets, and a RENAMED section holds only FROM and TO lines.

**Decisions**: D259, D261

#### Scenario: Text above the first section fails
- **GIVEN** a delta whose first line is a sentence
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the line

#### Scenario: Text before the first requirement fails
- **GIVEN** an ADDED section with a paragraph between its header and its first requirement
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the paragraph

### Requirement: A delta that creates a capability has a real Purpose

A delta whose capability has no main spec SHALL hold exactly one `## Purpose` of at least 50 characters that is not a stub (`TBD`, `TODO`, `Update Purpose after archive`); a delta of an existing capability SHALL NOT hold one. `delta-lint` fails on a missing, short, stub, repeated or misplaced Purpose.

**Decisions**: D261

#### Scenario: A stub Purpose fails
- **GIVEN** a delta that creates a capability and whose Purpose is `TBD`
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the Purpose

#### Scenario: A Purpose in a delta of an existing capability fails
- **GIVEN** a capability that has a main spec and a delta that holds a Purpose
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the Purpose

### Requirement: Every requirement cites decisions and every scenario has Given, When and Then

`delta-lint` SHALL fail on an ADDED or MODIFIED requirement with no `**Decisions**:` line that holds an ID, with no scenario, or with a scenario that lacks `**GIVEN**`, `**WHEN**` or `**THEN**`, which OpenSpec does not check. Lines inside code fences are not read.

**Decisions**: D259, D596

#### Scenario: A requirement without a Decisions line fails
- **GIVEN** an ADDED requirement with no Decisions line
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the requirement

#### Scenario: A scenario without Then fails
- **GIVEN** a scenario with a Given and a When and no Then
- **WHEN** `delta-lint` runs
- **THEN** it fails and names the scenario and the missing word

### Requirement: A change adds only to capabilities it owns

`disjoint` SHALL fail on a delta for a capability that another change owns, on a capability with a spec or delta and no owner or two owners, and on a change without an ownership file. An `amend-*` change MAY hold a delta for a capability it does not own, but only with MODIFIED requirements.

**Decisions**: D259, D590

#### Scenario: A foreign delta fails
- **GIVEN** change `alpha` owns a capability and change `beta` has a delta for it
- **WHEN** `disjoint` runs
- **THEN** it fails and names `beta`, the capability and `alpha`

#### Scenario: An amend change that adds fails
- **GIVEN** an `amend-*` change with an ADDED section for a capability it does not own
- **WHEN** `disjoint` runs
- **THEN** it fails and says that the change must be MODIFIED-only

### Requirement: A requirement name occurs once

`disjoint` SHALL fail on a requirement name that occurs in two active changes under any header, that an ADDED or RENAMED TO header repeats from a main spec or an archived change, or that two main specs or archived changes define. A MODIFIED name that matches its main spec is not a duplicate.

**Decisions**: D259, D590

#### Scenario: One name in two active changes fails
- **GIVEN** two active changes that each add a requirement of the same name
- **WHEN** `disjoint` runs
- **THEN** it fails and names both places

### Requirement: Prefixes of two changes do not overlap

`disjoint` SHALL fail on two changes whose prefixes are the same path or one inside the other, unless `openspec/ownership/_lists.json` has a `handoff` entry `{path, from, to, after}` for that path and pair and `to` needs `after`, directly or through other changes, so that `after` is archived before `to` edits the path. A shared string prefix that is no path prefix is no overlap.

**Decisions**: D590, D646

#### Scenario: A file inside another change's folder fails
- **GIVEN** change `alpha` lists a folder and change `beta` lists a file inside it, and no handoff names that file
- **WHEN** `disjoint` runs
- **THEN** it fails and names both prefixes and the overlapping path

#### Scenario: A handoff whose receiver does not wait fails
- **GIVEN** a handoff entry for that file from `alpha` to `beta` with `after` set to `alpha`, and `beta` does not need `alpha`
- **WHEN** `disjoint` runs
- **THEN** it fails and says that `beta` does not need `alpha`

### Requirement: A generator output is not a prefix

`disjoint` SHALL fail on a change whose prefix is a path that a generator writes. The outputs are the `outputs[]` exported by each `tests/tools/gen/*.mjs` and are listed nowhere else; two generators that write one output fail too. A folder that holds outputs is allowed.

**Decisions**: D590, D646

#### Scenario: An output claimed as a prefix fails
- **GIVEN** a generator that exports an output and a change that lists that output as a prefix
- **WHEN** `disjoint` runs
- **THEN** it fails and names the change, the prefix and the generator

### Requirement: A branch stays inside the prefixes of its change

`prefix` SHALL fail on a path in `<base>...HEAD` outside the base-tip prefixes of `openspec/ownership/<id>.json`, `openspec/changes/<id>/`, that file, the base-tip generator outputs and the archive outputs of `<id>` (its dated archive folder, `openspec/receipts/<id>.json`, the main specs of its capabilities), where the branch `<type>/<id>` names `<id>`. It SHALL load those generators from a copy of the base tip, never from the checkout. A rename counts both paths.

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

### Requirement: A branch only narrows its own ownership file

`prefix` SHALL fail when a branch adds to its own ownership file a prefix that no prefix at the base tip covers. A branch MAY remove a prefix or replace it by a path inside it. Widening is a Main pull request, and `openspec/ownership/**` is on the owner-merge list.

**Decisions**: D646, D689, D699

#### Scenario: A branch that claims a path by listing it fails
- **GIVEN** a branch that adds a prefix to its own ownership file and edits a file under it
- **WHEN** `prefix` runs
- **THEN** it fails on the added prefix and on the edit

#### Scenario: A branch that removes a prefix passes
- **GIVEN** a branch that removes a prefix from its own ownership file
- **WHEN** `prefix` runs
- **THEN** it reports nothing

### Requirement: A branch that names no change is not checked

`prefix` SHALL need the base tip as `<base>` and fail without it. It SHALL check nothing for a branch that is not `<type>/<id>` of a change with an ownership file at the base tip, such as Main's archive and integration branches. It reads a branch diff, and it is no step of the record.

**Decisions**: D646, D664

#### Scenario: An integration branch passes
- **GIVEN** a branch named `integration/wave-2` that edits any file
- **WHEN** `prefix` runs with the base tip
- **THEN** it reports nothing

#### Scenario: A missing base fails
- **GIVEN** a call without a base
- **WHEN** `prefix` runs
- **THEN** it fails and says that it needs the base tip

### Requirement: A main spec names paths and fixture ids that exist

`refs` SHALL fail on a code span in a main spec that names a repository path that does not exist or a fixture id that is not in its fixture. A name with no folder is a path at the repository root when it ends in `.json`, `.jsonl`, `.md`, `.mjs`, `.cjs`, `.js`, `.ts`, `.yml` or `.yaml`. With `change` it also reads the delta of that change, so `archive` checks the paths that the change creates once they exist; an active change that `archive` does not process SHALL NOT be checked.

**Decisions**: D259, D590

#### Scenario: A missing path fails
- **GIVEN** a main spec whose code span names a file that is not in the repository, in a folder or at the root
- **WHEN** `refs` runs
- **THEN** it fails and names the spec, the line and the path

#### Scenario: An unknown fixture id fails
- **GIVEN** a main spec that names `<fixture>.json#<id>` and the fixture has no entry with that `id`
- **WHEN** `refs` runs
- **THEN** it fails and names the fixture and the id

#### Scenario: A span that is no path is not read
- **GIVEN** a span with a placeholder, a glob, `~`, `$` or `:`, a span with no extension, a name with no folder and none of those extensions, such as `permissions.pr`, and a path inside a code fence or in prose
- **WHEN** `refs` runs
- **THEN** it reports nothing for them

#### Scenario: A path that the change will create passes until archive
- **GIVEN** an active change whose delta names a path that does not exist yet
- **WHEN** `refs` runs without `change` and then with `change` set to that change
- **THEN** the first run reports nothing and the second fails and names the delta, the line and the path

### Requirement: A cited decision is in the ledger and is not deferred

`ledger` SHALL fail on an ID in a `**Decisions**:` line of a main-spec requirement, or of an ADDED or MODIFIED requirement of an active change, that is not a row of the ledger or whose row is `deferred`. The ledger is `docs/decisions.md` and the files directly under `docs/decisions`; the history files are not read.

**Decisions**: D259, D599

#### Scenario: An unknown ID fails
- **GIVEN** a requirement that cites an ID that is no row of the ledger
- **WHEN** `ledger` runs
- **THEN** it fails and names the spec, the line and the ID

#### Scenario: A deferred ID fails
- **GIVEN** a requirement that cites a deferred row
- **WHEN** `ledger` runs
- **THEN** it fails and says that the row is deferred

### Requirement: The rows of the ledger are consistent

`ledger` SHALL fail on a duplicate ID; on an `active` row that no requirement cites; on a `history` row that is uncited and has no superseding ID, or whose superseding ID is not a row; on a `deferred` row without a `**v2.1 (§17):**` line that holds a clause; on a row-shaped line that is no row; and on a ledger with no row. A `plan-reading` row is exempt from citation.

**Decisions**: D259, D343, D599

#### Scenario: An uncited active row fails
- **GIVEN** an active row that no requirement cites
- **WHEN** `ledger` runs
- **THEN** it fails and names the row

#### Scenario: An uncited plan-reading row passes
- **GIVEN** a plan-reading row that no requirement cites
- **WHEN** `ledger` runs
- **THEN** it reports nothing for that row

#### Scenario: A deferred row without a pointer fails
- **GIVEN** a deferred row that has no v2.1 line
- **WHEN** `ledger` runs
- **THEN** it fails and names the row

### Requirement: Every plan unit is mapped

The coverage script SHALL fail on a unit of `openspec/plan-units/<section>.json` that no `openspec/coverage/<change>.json` maps to requirement names, to `history` or to `deferred`, on a duplicate unit ID, on a mapped name that no change defines, and on a decision ID that is not a row of the ledger. A unit whose text is an `Implements:` line is history and makes no unit.

**Decisions**: D262, D275, D659

#### Scenario: An unmapped unit fails
- **GIVEN** a unit that no coverage file maps
- **WHEN** the coverage script runs
- **THEN** it fails and names the unit and its file

#### Scenario: A name that no change defines fails
- **GIVEN** a mapping to a requirement name that no main spec and no change defines
- **WHEN** the coverage script runs
- **THEN** it fails and names the unit and the name

#### Scenario: An Implements line makes no unit
- **GIVEN** a unit whose text is an `Implements:` line and that no coverage file maps
- **WHEN** the coverage script runs
- **THEN** it reports nothing for that unit

### Requirement: A history or deferred mapping names a matching ledger ID

A `history` mapping SHALL name ledger IDs whose status is `history` and that have a superseding ID, and a `deferred` mapping SHALL name IDs whose status is `deferred`. The coverage script fails on any other ID, and on a mapping that holds none or more than one of requirements, `history` and `deferred`.

**Decisions**: D262, D599

#### Scenario: A history mapping to an active row fails
- **GIVEN** a `history` mapping that names an active row
- **WHEN** the coverage script runs
- **THEN** it fails and says that the status is active, not history

#### Scenario: A history row without a superseding ID fails
- **GIVEN** a `history` mapping that names a history row with no superseding ID
- **WHEN** the coverage script runs
- **THEN** it fails and says that the row has no superseding ID

### Requirement: The coverage check lives in the conversion only

The coverage script, its tests and its data, the plan-units and coverage folders, SHALL exist only in the conversion pull request and under the tag `openspec-conversion`; the last commit of the pull request deletes them. The check is no guard of `openspec:check`, and Main and the two conversion reviewers run it once.

**Decisions**: D338, D628, D640, D656

#### Scenario: Main holds none of it
- **GIVEN** the conversion pull request is merged
- **WHEN** the files of `main` are listed
- **THEN** none of the coverage script, its tests, the plan-units folder or the coverage folder is there, and the tag `openspec-conversion` still holds them
