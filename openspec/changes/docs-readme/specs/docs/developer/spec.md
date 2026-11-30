## Purpose

The developer docs let a contributor change Calmer without asking: they hold the module rule, the steps to add a provider, a config key or an init question, the sandbox rules and the release runbook, and every one of them stays checkable against the repository.

## ADDED Requirements

### Requirement: The developer docs cover the architecture and the module rule

`docs/dev/architecture.md` SHALL describe the architecture and state the module rule that `core` never imports `providers` or `clients` and that only the composition root and the dispatcher import all three, which a test enforces.

**Decisions**: D135

#### Scenario: The module rule in the doc

- **GIVEN** `docs/dev/architecture.md`
- **WHEN** it is read
- **THEN** it states the import rule and names the test that enforces it

### Requirement: The developer docs hold a short ports tip

`docs/dev/ports.md` SHALL hold a tip of about 10 lines that parallel worktrees need different dev-server ports and that Calmer allocates none, and a docs-guard fixture SHALL pin it.

**Decisions**: D135

#### Scenario: The tip grows into an allocator

- **GIVEN** a ports page that describes a port allocator
- **WHEN** the docs-guard fixture runs
- **THEN** it fails

### Requirement: The developer docs explain how to add a provider

`docs/dev/providers.md` SHALL explain how to add a provider through the adapter contract suite.

**Decisions**: D135

#### Scenario: A new provider

- **GIVEN** a contributor who follows the page
- **WHEN** they finish the steps
- **THEN** the adapter contract suite is the check that names what is missing

### Requirement: The developer docs explain how to add a config key or an init question

`docs/dev/config-keys.md` SHALL explain that a new config key or init question needs a registry row, its copy file, and a regenerated key catalog.

**Decisions**: D135, D120

#### Scenario: A key without its copy

- **GIVEN** a registry row with no copy file
- **WHEN** the steps of the page are followed
- **THEN** the page says the copy file and the regenerated catalog come next

### Requirement: The developer docs describe the sandbox repository

`docs/dev/sandbox.md` SHALL state the purpose of the permanent private sandbox repository `ctxr-dev/calmer-e2e-sandbox`, what tests may do there, the reset procedure and the live-guard.

**Decisions**: D054

#### Scenario: A test wants to write to a foreign repository

- **GIVEN** the sandbox page
- **WHEN** it is read
- **THEN** it says the live-guard stops a call that reaches a repository other than the sandbox

### Requirement: The developer docs hold the release runbook and the ADRs

`docs/dev/release.md` SHALL hold the release runbook and `docs/dev/adr/` SHALL hold the architecture decision records.

**Decisions**: D135

#### Scenario: A release

- **GIVEN** a maintainer who starts a release
- **WHEN** they open the runbook
- **THEN** the steps run from the tag to the published package in order

### Requirement: Docs scope leaves the ledger and the archived history to Main

The docs change SHALL own `docs/**` except `docs/decisions.md`, `docs/decisions/**`, docs/contribute.md and docs/dev/outside-pull-requests.md; the archived plan history (appendix §A and §E) SHALL live in one file under `docs/decisions/history/`, linked from `docs/decisions.md`, and SHALL NOT be converted.

**Decisions**: D329

#### Scenario: A docs edit under the ledger

- **GIVEN** a docs change that edits a file under `docs/decisions/`
- **WHEN** the prefix guard runs
- **THEN** it fails
