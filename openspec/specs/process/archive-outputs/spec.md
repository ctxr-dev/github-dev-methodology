# process/archive-outputs Specification

## Purpose
Which main specs a pull request that archives a change may write. `prefix` passes the dated archive folder, the receipt and the main specs that the delta specs of the change name, for an `amend-*` change that owns no capability as for a change that owns some, and it refuses every other main spec.

## Requirements

### Requirement: The main specs of an archive are the ones its deltas name

The main specs that an archive pull request of the change `<id>` may write SHALL be the files `openspec/specs/<capability>/spec.md` of the capabilities that its delta specs `openspec/changes/<id>/specs/<capability>/spec.md` name at the base tip, for a change that owns those capabilities and for an `amend-*` change that owns none. `prefix` SHALL read those delta specs from the base tip, never from the branch.

**Decisions**: D646, D664

#### Scenario: An amend change archives the main spec its delta names
- **GIVEN** the branch `chore/amend-alpha`, an `amend-*` change that owns no capability and holds a delta for `process/flow`, and a pull request that adds its dated archive folder and its receipt and edits the main spec of `process/flow`
- **WHEN** `prefix` runs
- **THEN** it reports nothing

#### Scenario: A main spec that no delta names is refused
- **GIVEN** an archive branch of a change whose deltas name `process/flow`, and an edit of the main specs of `process/local-gate` and `process/archive-chain` in the same pull request
- **WHEN** `prefix` runs
- **THEN** it names the two main specs that no delta names and not the main spec of `process/flow`

#### Scenario: A file of an owned capability that no delta names is refused
- **GIVEN** a change that owns a capability and holds a delta for it, and a pull request that edits the main spec of that capability and another file in the folder of that capability
- **WHEN** `prefix` runs
- **THEN** it names the other file and not the main spec

#### Scenario: A delta that the branch adds names nothing
- **GIVEN** a branch that adds a delta spec for a capability to its own change folder and edits the main spec of that capability
- **WHEN** `prefix` runs
- **THEN** it names the main spec, because the base tip holds no delta for that capability
