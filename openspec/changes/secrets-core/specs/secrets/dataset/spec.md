## Purpose

The secrets dataset is the pattern data that the masker engine reads: one folder inside the digested plugin tree, one rule format, one loader whose digest is the dataset part of every scan epoch. Wave 1 ships a hand-written dataset v0 in the final format so that the engine, the floors and the canary tests run before the generated shards exist.

## ADDED Requirements

### Requirement: The dataset lives under one folder that the masker version digests

All dataset files SHALL lie under `plugins/calmer/skills/calmer/assets/data/secrets`, inside the folder that the masker version digests; the repo rule `tests/repo-rules/secrets-data.test.mjs` SHALL load the real dataset through a reader that records the paths it opens and SHALL fail when one lies outside that folder.

**Decisions**: D418, D413

#### Scenario: A pattern file outside the folder

- **GIVEN** a loader change that reads a rule file from another folder
- **WHEN** the repo rule runs
- **THEN** the rule fails and names the path

### Requirement: Dataset v0 is hand-written in the final format

Wave 1 SHALL ship `plugins/calmer/skills/calmer/assets/data/secrets/shards/v0.jsonl`, hand-written in the final format: the 11 core rules plus the vendor-prefix rules, each with examples, loaded by the same loader that the generated shards use and replaced by them in wave 2.

**Decisions**: D307, D612

#### Scenario: v0 loads like a generated shard

- **GIVEN** dataset v0
- **WHEN** the loader reads it
- **THEN** it returns the rules and a digest with the same shape as for generated shards

### Requirement: A rule line has a fixed shape and a shard has at most 250 lines

A shard `<tier>-<nn>.jsonl` SHALL hold one rule per line, at most 250 lines, each with `id` (`<source>/<rule id>`), `source`, `tier` (1 or 2), `literals`, `regex` (a JavaScript source), `flags` and `examples` (at least one); a tier 2 rule SHALL also have `minEntropy` and `minLength`, and any rule MAY have `prefix` (the registered mask prefix, 8 characters at most) and `heuristic`.

**Decisions**: D613, D305

#### Scenario: A rule without an example

- **GIVEN** a rule line with no `examples`
- **WHEN** the loader validates it
- **THEN** the load fails

### Requirement: The loader returns entries and the digest of the bytes it read

The dataset loader SHALL be `loadFolder` over `plugins/calmer/skills/calmer/assets/data/secrets/shards/` with the rule schema and SHALL return `{entries, digest}` as Main froze it, with the digest taken over the bytes that the loader read; it is the dataset part of the `scanEpoch` and the only digest of data.

**Decisions**: D413, D410

#### Scenario: The reader returns other bytes

- **GIVEN** a reader that returns bytes that differ from the file's
- **WHEN** the loader loads through it
- **THEN** the digest follows the bytes returned

### Requirement: The eleven core rules are fixed

The core rules SHALL be PEM, JWT, URL credentials, netrc, npmrc, Authorization headers, Slack webhooks, Discord webhooks, Azure SAS, Azure connection strings and named assignments; they SHALL be BLOCK rules and the inline fallback of the masker.

**Decisions**: D304, D612

#### Scenario: A core rule matches without the generated shards

- **GIVEN** only the core rules
- **WHEN** a Slack webhook is scanned
- **THEN** it is a hit

### Requirement: Vendor-prefix rules come from vendor documents and say when they guess

The vendor-prefix rules SHALL come from the vendors' own documents and SHALL be marked `heuristic` where no vendor statement exists (OpenAI, Google, DigitalOcean, Databricks, Linear, Docker, Postman, JFrog, Sentry, Terraform Cloud, Discord, AWS `ABSK`, Anthropic `oat01` and `ort01`); the heuristics SHALL be contextual only.

**Decisions**: D612, D304

#### Scenario: A heuristic rule

- **GIVEN** a rule marked `heuristic`
- **WHEN** the profiles load
- **THEN** it is in the MASK profile only

### Requirement: The mask prefixes are a registered list

prefixes.json SHALL be the registered list of type prefixes for the mask format, each 8 characters or fewer, and a rule's `prefix` SHALL come from it.

**Decisions**: D305, D612

#### Scenario: An unregistered prefix

- **GIVEN** a rule whose `prefix` is not in the list
- **WHEN** the dataset test runs
- **THEN** it fails

### Requirement: Each rule's own examples are committed and must hit

Each rule's own examples SHALL be committed in the shards, and the floors test SHALL require that every example is found by its rule; where GitHub push protection refuses token-shaped examples, the examples SHALL be stored in two parts that the loader joins.

**Decisions**: D625, D620

#### Scenario: A rule's literal is removed

- **GIVEN** a rule whose literal no longer occurs in its example
- **WHEN** the examples test runs
- **THEN** the test fails
