## MODIFIED Requirements

### Requirement: The skill folder holds references and assets by kind

The skill folder `plugins/calmer/skills/calmer/` SHALL hold a scripts folder and an assets folder with the subfolders registry (key rows only), data (`data/secrets` holds the secret dataset: shards, manifest and notices), sinks (one file per slice), profiles, contracts, guard, outcome-copy, posted, documents (`<slice>-*.graphql`), contribute and codex (`calmer.rules`). `skill-surfaces` adds SKILL.md and the references folder; `contribute-fix-back` adds references/contributing.md.

**Decisions**: D432, D260, D418

#### Scenario: The skeleton has every assets subfolder
- **GIVEN** the repository after the rename
- **WHEN** the assets folder of the skill is listed
- **THEN** each subfolder named above exists, and SKILL.md and the references folder are not yet there

#### Scenario: Each assets subfolder holds its own kind of file
- **GIVEN** the repository after the rename
- **WHEN** the assets subfolders of the skill are read
- **THEN** `data/secrets` holds the secret dataset: shards, manifest and notices
- **AND** sinks holds one file per slice, documents holds `<slice>-*.graphql` and codex holds `calmer.rules`

## ADDED Requirements

### Requirement: The assets folder has no secrets folder of its own

The assets folder of the skill SHALL NOT hold a subfolder `secrets` of its own: the secret dataset is in `data/secrets`.

**Decisions**: D432, D260, D418

#### Scenario: The assets folder has no secrets subfolder
- **GIVEN** the repository after the rename
- **WHEN** the assets folder of the skill is listed
- **THEN** there is no `assets/secrets`
- **AND** the secret dataset is in `assets/data/secrets`
