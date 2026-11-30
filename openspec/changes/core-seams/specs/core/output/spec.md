## Purpose

Every command reports through one JSON envelope with frozen schemas and golden fixtures, and the skill prints fixed tables verbatim. This capability fixes the envelope, the list of frozen payloads and the rule that the skill never rewrites a table, so that an agent, a hook and a test read the same bytes.

## ADDED Requirements

### Requirement: JSON output is one envelope

A command's JSON output SHALL be the envelope `{proto, ok, data, warnings, errors}`, where `proto` is the envelope counter and not the on-disk `v`.

**Decisions**: D432

#### Scenario: A failing command still returns the envelope

- **GIVEN** a command that fails with a usage error
- **WHEN** it runs with `--json`
- **THEN** it prints one envelope with `ok` false and one entry in `errors`

### Requirement: Output schemas are frozen with golden fixtures

The schemas of status rows, events, previews, the init payloads (`init --menu`, `--questions`, `--answers`), `doctor --json`, the secret-masking contracts (the mask format, `manifest.json`, `secrets-allow.json`, the block and push records) and the review contracts SHALL be frozen, each with golden fixtures in `tests/fixtures/contracts/`.

**Decisions**: D432, D222

#### Scenario: Every frozen schema has a golden

- **GIVEN** the list of frozen payloads
- **WHEN** the contract test runs
- **THEN** each has a schema and a golden fixture, and each fixture validates against its schema

### Requirement: The events golden starts as a hand-written seed

The events golden file SHALL start as a seed that Main writes by hand. The `attention` cases of the outcomes slice SHALL extend it, and the integration pass SHALL check that the two agree.

**Decisions**: D432, D222

#### Scenario: A seed passes before outcomes exist

- **GIVEN** the seed events golden and no `attention` code
- **WHEN** the events schema test runs
- **THEN** the seed validates

### Requirement: The skill prints fixed tables verbatim

The skill SHALL print `status`, `worktrees list`, previews and any `doctor` table verbatim and never summarise them. The columns SHALL be fixed in this capability.

**Decisions**: D180, D432

#### Scenario: A table is not summarised

- **GIVEN** a `status` table of five rows
- **WHEN** the skill shows it
- **THEN** it shows the five rows with the frozen columns and adds no summary in place of them
