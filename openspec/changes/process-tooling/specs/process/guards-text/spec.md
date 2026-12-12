## ADDED Requirements

### Requirement: A branch names its change by the longest ownership id

`prefix` SHALL name the change of a branch `<type>/<rest>` as the longest id in `openspec/ownership` at the base tip that equals `<rest>` or is followed by `-` in it (`fix/doctor-r1` names `doctor`, `docs/process-tooling-d768` names `process-tooling`).

**Decisions**: D646, D664

#### Scenario: A suffixed branch is checked against the longest id
- **GIVEN** the ids `contribute` and `contribute-fix-back`, and the branches `fix/contribute-fix-back-r1` and `fix/doctor-r1`, each with an edit outside the prefixes of the id it names
- **WHEN** `prefix` runs
- **THEN** the first is checked against `contribute-fix-back` and the second against `doctor`, and both fail and name the path

### Requirement: A branch that names no change fails

`prefix` SHALL fail on a branch whose name fits no id, and the finding SHALL name the ownership file that does not exist.

**Decisions**: D646, D664

#### Scenario: A branch that names no change fails
- **GIVEN** the branches `fix/ghost`, `fix/doctors` and `integration/wave-2`, and no id that equals their name or starts it before a dash
- **WHEN** `prefix` runs, whatever the branch changes and even when it changes nothing
- **THEN** it fails and names the missing file, such as `openspec/ownership/ghost.json`

### Requirement: A branch name is a type and a name

`prefix` SHALL fail on a branch name that is not `<type>/<name>`.

**Decisions**: D646, D664

#### Scenario: A branch without a type fails
- **GIVEN** a branch named `doctor` or `fix/`
- **WHEN** `prefix` runs
- **THEN** it fails and says that the branch is not `<type>/<name>`

### Requirement: An ownership branch changes only ownership files

A branch `chore/ownership-<suffix>` SHALL pass `prefix` only when every changed path is under `openspec/ownership/`; the finding names each other path, and an empty diff fails.

**Decisions**: D646, D664

#### Scenario: An ownership branch changes only ownership files
- **GIVEN** the branch `chore/ownership-evals-starter` that edits `openspec/ownership/evals.json` and `src/a.txt`
- **WHEN** `prefix` runs
- **THEN** it names only `src/a.txt`, and the same branch with an empty diff fails
