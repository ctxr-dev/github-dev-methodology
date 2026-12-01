## MODIFIED Requirements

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

