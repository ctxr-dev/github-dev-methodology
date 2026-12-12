## MODIFIED Requirements

### Requirement: The skill folder holds references and assets by kind

The skill folder `plugins/calmer/skills/calmer/` SHALL hold a scripts folder and an assets folder with the subfolders registry (key rows only), data, sinks, profiles, contracts, guard, outcome-copy, posted, documents, contribute and codex. The assets folder SHALL NOT hold a subfolder `secrets` of its own. `skill-surfaces` adds SKILL.md and the references folder; `contribute-fix-back` adds references/contributing.md.

**Decisions**: D432, D260, D418

#### Scenario: The skeleton has every assets subfolder
- **GIVEN** the repository after the rename
- **WHEN** the assets folder of the skill is listed
- **THEN** each subfolder named above exists, there is no `assets/secrets`, and SKILL.md and the references folder are not yet there

#### Scenario: Each assets subfolder holds its own kind of file
- **GIVEN** the repository after the rename
- **WHEN** the assets subfolders of the skill are read
- **THEN** `data/secrets` holds the secret dataset: shards, manifest and notices
- **AND** sinks holds one file per slice, documents holds `<slice>-*.graphql` and codex holds `calmer.rules`
