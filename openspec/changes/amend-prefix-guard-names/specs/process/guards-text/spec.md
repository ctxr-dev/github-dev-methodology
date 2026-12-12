## MODIFIED Requirements

### Requirement: A branch stays inside the prefixes of its change

`prefix` SHALL name the change of a branch `<type>/<rest>` as the longest id in `openspec/ownership` at the base tip that equals `<rest>` or is followed by `-` in it. It SHALL fail on a path in `<base>...HEAD` outside the base-tip prefixes of its change (ownership file, folder, generator and archive outputs), loading generators from a base-tip copy. It SHALL fail on a branch that names no change or is not `<type>/<name>`. A `chore/ownership-<suffix>` branch SHALL change only ownership files.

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

#### Scenario: The generators come from a copy of the base tip
- **GIVEN** a branch that edits a generator of the checkout and a file that the edited generator would write
- **WHEN** `prefix` runs
- **THEN** the generators that decide the outputs are loaded from a copy of the base tip and never from the checkout, so the file is named as outside the prefixes

#### Scenario: A rename counts both paths
- **GIVEN** a branch that renames a file from a path inside its prefixes to a path outside them, or the other way round
- **WHEN** `prefix` runs
- **THEN** it names the path outside the prefixes, whichever side of the rename it is on
