## MODIFIED Requirements

### Requirement: The skill folder holds references and assets by kind

The skill folder `plugins/calmer/skills/calmer/` SHALL hold a scripts folder and an assets folder with the subfolders registry (key rows only), data (`data/secrets` holds the secret dataset: shards, manifest and notices), sinks (one file per slice), profiles, contracts, guard, outcome-copy, posted, documents (`<slice>-*.graphql`), contribute and codex (`calmer.rules`). The assets folder SHALL NOT hold a subfolder `secrets` of its own. `skill-surfaces` adds SKILL.md and the references folder; `contribute-fix-back` adds references/contributing.md.

**Decisions**: D432, D260, D418

#### Scenario: The skeleton has every assets subfolder
- **GIVEN** the repository after the rename
- **WHEN** the assets folder of the skill is listed
- **THEN** each subfolder named above exists, there is no `assets/secrets`, and SKILL.md and the references folder are not yet there
