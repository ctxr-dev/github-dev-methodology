## MODIFIED Requirements

### Requirement: The guard and data assets have fixed files

The data folder SHALL hold overlap-topics.json, review-people.json and the subfolders secrets (the secret dataset) and unicode (unicode-classes.json), and no other file or folder, so it holds no owners.json. The guard folder SHALL hold the generated fallback.json and git-options.json and the hand-written readers.json (the verbs that only read), hook-env-allow.json (the variables that may stand in front of a verb that runs hooks) and hook-switches.json (the known switches that the banner names).

**Decisions**: D432, D532, D418, D396, D904

#### Scenario: A generated guard file is not hand-edited
- **GIVEN** the generated fallback.json
- **WHEN** its generator runs again
- **THEN** the file is byte-identical, and the hand-written guard files are not touched

#### Scenario: The data folder holds the files that the code reads
- **GIVEN** the repository
- **WHEN** the data folder of the skill is listed
- **THEN** it holds overlap-topics.json, review-people.json, secrets and unicode, and no owners.json
