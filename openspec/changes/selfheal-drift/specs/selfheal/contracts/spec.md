## Purpose

The contracts table lists what Calmer expects from its own fixed dependencies and how to check each expectation read-only, so that an upstream change shows up as a plain-language finding before it harms the user.

## ADDED Requirements

### Requirement: Contracts: only Calmer's own fixed dependencies are probed

The table SHALL cover only `git`, `gh`, the hook and plugin interfaces of the three clients, and GitHub REST and GraphQL; a tracker tool that the agent drives SHALL NOT be probed.

**Decisions**: D179, D190

#### Scenario: A tracker tool has no row

- **GIVEN** tracker `other` with a hint that names a Jira tool
- **WHEN** the table is built
- **THEN** it holds no row for that tool

### Requirement: Contracts: rows live one file per surface and GitHub rows come through the provider

Rows for `git`, the three clients and Calmer itself SHALL live in `assets/contracts/<surface>.json`, one file per surface; rows for GitHub SHALL live with the GitHub provider and reach the table through `provider.contracts()`. A row SHALL be `{id, surface, kind, tier, run|rest|schema|events, expect, lock, client, files, changelog, plain{what, affects}, slow}`.

**Decisions**: D191, D749

#### Scenario: A GitHub row reaches the table

- **GIVEN** a GitHub contract file in the provider
- **WHEN** the table is read
- **THEN** its rows appear through `provider.contracts()`

### Requirement: Contracts: a test checks every row

A test in `npm test` SHALL check that every row has a read-only command or an in-process check, a plain-language text, a changelog URL and listed files that exist.

**Decisions**: D191

#### Scenario: A row with a missing file fails

- **GIVEN** a row that lists a file which does not exist
- **WHEN** `npm test` runs
- **THEN** the contract test fails and names the row

### Requirement: Contracts: every shipped GraphQL document is covered by a row

Every GraphQL document that the query loader loads from `assets/documents/<slice>/<name>.graphql`, one folder per slice, SHALL be covered by a contract row, and a test SHALL assert it.

**Decisions**: D081, D191, D749

#### Scenario: An uncovered document fails

- **GIVEN** a shipped document that no row covers
- **WHEN** the contract test runs
- **THEN** it fails and names the document

### Requirement: Contracts: a client floor is a row with a lock

Each client floor SHALL be a `--version` row with a `lock` field, so that a client below its floor is a broken lock row and the cap of that client has one source.

**Decisions**: D071, D191

#### Scenario: An old client is a broken lock row

- **GIVEN** a client older than its floor
- **WHEN** the row is checked
- **THEN** the lock row is broken and caps that client

### Requirement: Contracts: lock-pattern rows turn an upstream rename into drift

Contract rows SHALL check with `--help` probes that `claude plugin --help`, `omp plugin --help` and `codex plugin --help` still list the lifecycle commands that the lifecycle lock pattern matches, and that each client's `--help` still names the nested-client flags of the nested-client pattern.

**Decisions**: D179, D191

#### Scenario: A renamed lifecycle command

- **GIVEN** a client whose `plugin --help` no longer lists a matched command
- **WHEN** the table is checked
- **THEN** the lifecycle row fails and a drift group opens

### Requirement: Contracts: the deny-form row never lowers an authority

Each client whose `denyForm` is not `none` SHALL have a `--version` row with no `lock` field, using the newest tested version `testedUpTo`; a newer client SHALL be a drift group, shown by `doctor` as the yellow line "locks untested on <client> <version>" and repeated at most once per 24 hours as one banner line; a failed canary or a version below the minimum SHALL stay red.

**Decisions**: D660, D650

#### Scenario: A newer client warns only

- **GIVEN** a client version above `testedUpTo`
- **WHEN** the row is checked
- **THEN** `doctor` shows the yellow line and no authority is lowered

### Requirement: Contracts: the secret-pattern data row is a fifth kind

`secrets.pattern-data` SHALL be a row of kind `data`, an in-process check of a local file with no spawn, run in the session and doctor tiers; it SHALL pass when the manifest hash equals the data, every required source is present and there are at least 1,000 rules; age SHALL only warn, at 60 days and loudly at 120, and the row SHALL have no `lock` field.

**Decisions**: D306, D621, D615

#### Scenario: Old data warns and does not fail

- **GIVEN** pattern data that is 130 days old and otherwise valid
- **WHEN** the row is checked
- **THEN** it passes with a loud warning and caps nothing

### Requirement: Contracts: probes are read-only behind a 16-line allowlist

Probes SHALL be limited to a 16-line allowlist: `--version`, `--help` for known `gh` and `git` groups, `plugin validate`, `plugin … --help`, `execpolicy check`, `worktree list --porcelain`, REST GETs and GraphQL queries; `gh auth token`, `gh auth status`, every mutation and any hidden `gh` extension stub SHALL be refused.

**Decisions**: D191

#### Scenario: A refused probe

- **GIVEN** a row whose command is `gh auth token`
- **WHEN** the probe runs
- **THEN** it is refused and nothing is spawned

### Requirement: Contracts: the GraphQL probe checks every document and the schema

The GraphQL probe SHALL send one request with `query Ping` plus every shipped document and `operationName: Ping`, and SHALL read the schema through introspection for `isDeprecated` and for new mutations that the guard classifier calls a near-miss or administration name and the guard table does not hold. It SHALL keep no word list of its own and SHALL go through the scheduler.

**Decisions**: D191, D311, D081

#### Scenario: A new merge mutation is flagged

- **GIVEN** an introspection result with a new mutation `enqueuePullRequest2`
- **WHEN** the classifier of the guard generator is applied
- **THEN** the mutation is flagged

#### Scenario: A new mutation outside the old merge pattern is flagged

- **GIVEN** an introspection result with new mutations `approvePullRequestFoo` and `deleteRepositoryRulesetX` that the guard table does not hold
- **WHEN** the probe runs
- **THEN** the status is broken and the detail names both mutations

### Requirement: Contracts: a probe that cannot run is NOT CHECKED

Each probe SHALL have a 30 second timeout, the limit of every read inside a hook, which is below the 40 second deadline of node, the 50 second launcher watchdog and the 60 second client timeout; a timeout or a missing tool SHALL be "NOT CHECKED" and SHALL be neither an error nor a cap.

**Decisions**: D191, D749

#### Scenario: A missing tool

- **GIVEN** `codex` is not installed
- **WHEN** its rows are checked
- **THEN** they read NOT CHECKED and no cap is applied

### Requirement: Contracts: no GitHub probe runs when the profile uses no GitHub

Probes SHALL come from `provider.probes()`; when the active profile uses no GitHub capability, no GitHub probe SHALL run and only `git` and the clients SHALL be checked.

**Decisions**: D193, D169

#### Scenario: The default profile

- **GIVEN** the built-in default profile
- **WHEN** the doctor tier runs
- **THEN** no GitHub request is made
