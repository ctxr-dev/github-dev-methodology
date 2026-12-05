## MODIFIED Requirements

### Requirement: A branch stays inside the prefixes of its change

`prefix` SHALL name the change of a branch `<type>/<rest>` as the longest id in `openspec/ownership` at the base tip that equals `<rest>` or is followed by `-` in it (`fix/doctor-r1` names `doctor`, `docs/process-tooling-d768` names `process-tooling`). It SHALL fail on a path in `<base>...HEAD` outside the base-tip prefixes of `openspec/ownership/<id>.json`, `openspec/changes/<id>/`, that file, the base-tip generator outputs and the archive outputs of `<id>` (its dated archive folder, `openspec/receipts/<id>.json`, the main specs of its capabilities). It SHALL load those generators from a copy of the base tip, never from the checkout. A rename counts both paths.

`prefix` SHALL fail on a branch whose name fits no id, and the finding SHALL name the ownership file that does not exist. It SHALL fail on a branch name that is not `<type>/<name>`. A branch `chore/ownership-<suffix>` SHALL pass only when every changed path is under `openspec/ownership/`; the finding names each other path, and an empty diff fails.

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

#### Scenario: A suffixed branch is checked against the longest id
- **GIVEN** the ids `contribute` and `contribute-fix-back`, and the branches `fix/contribute-fix-back-r1` and `fix/doctor-r1`, each with an edit outside the prefixes of the id it names
- **WHEN** `prefix` runs
- **THEN** the first is checked against `contribute-fix-back` and the second against `doctor`, and both fail and name the path

#### Scenario: A branch that names no change fails
- **GIVEN** the branches `fix/ghost`, `fix/doctors` and `integration/wave-2`, and no id that equals their name or starts it before a dash
- **WHEN** `prefix` runs, whatever the branch changes and even when it changes nothing
- **THEN** it fails and names the missing file, such as `openspec/ownership/ghost.json`

#### Scenario: A branch without a type fails
- **GIVEN** a branch named `doctor` or `fix/`
- **WHEN** `prefix` runs
- **THEN** it fails and says that the branch is not `<type>/<name>`

#### Scenario: An ownership branch changes only ownership files
- **GIVEN** the branch `chore/ownership-evals-starter` that edits `openspec/ownership/evals.json` and `src/a.txt`
- **WHEN** `prefix` runs
- **THEN** it names only `src/a.txt`, and the same branch with an empty diff fails
