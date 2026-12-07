## Purpose

Calmer is tracker-agnostic: it accepts any work key and ships no tracker adapter. This capability fixes what a work key is, how it is written in canonical form, and what the agent hands to Calmer and what it keeps on its own side.

## ADDED Requirements

### Requirement: Work keys are generic

`calmer work <key> [--brief-file <path>] [--type <t>] [--title <text>]` SHALL accept any key, such as `ABC-123`, `PROJ2-9`, `#42` or `42`. `naming.key_pattern` SHALL default to `[A-Z][A-Z0-9]+-\d+|#?\d+` and SHALL be used only in the key slot. No fixed prefix SHALL be assumed.

**Decisions**: D173

#### Scenario: Four key forms are accepted

- **GIVEN** the keys `ABC-123`, `PROJ2-9`, `#42` and `42`
- **WHEN** each is given to `calmer work`
- **THEN** each is accepted

### Requirement: A work key has one canonical form

The canonical form SHALL strip `#`, upper-case a key of letters and digits, and keep a bare number as a number. Lease identity SHALL be the pair (repo, canonical key), and the lease directory SHALL be named by the canonical key, whatever spelling the caller passes.

**Decisions**: D173

#### Scenario: Two spellings give one identity

- **GIVEN** the keys `#42` and `42` in one repo
- **WHEN** both are canonicalised
- **THEN** both give the key 42 and one lease identity

#### Scenario: Two spellings give one lease directory

- **GIVEN** `calmer work #42` run once and `calmer work 42` run after it in one repo
- **WHEN** the second run ends
- **THEN** the lease folder of the repo holds one directory, named 42

### Requirement: A key parsed from a branch name is a hint

A key parsed from a branch name SHALL be a labelled fallback hint that follows the configured pattern, and never a fixed-prefix guess.

**Decisions**: D173

#### Scenario: The hint is labelled

- **GIVEN** a branch whose name holds `PROJ2-9`
- **WHEN** a command reads the key from the branch
- **THEN** the key is shown as a hint taken from the branch name

### Requirement: Calmer ships no tracker adapter

Config SHALL keep `tracker.kind` (`none`, `github` or `other`) and an optional free-text `tracker.hint`, with no access-method setting. Calmer SHALL ship no tracker adapter, token handling or field mapping, and SHALL take from the agent only neutral data: the work key and, optionally, task text in a `--brief-file`.

**Decisions**: D183, D185, D187

#### Scenario: No access method exists

- **GIVEN** the config registry
- **WHEN** it is searched for a tracker access-method key
- **THEN** none exists

#### Scenario: The agent hands over a key and a brief

- **GIVEN** a Jira ticket that the agent read with the user's own tool
- **WHEN** it starts `calmer work PROJ2-9 --brief-file <path>`
- **THEN** Calmer stores the key and uses the brief text only

### Requirement: The skill gives the agent the tracker rules

The skill SHALL tell the agent to use whatever tracker tool the user has and to learn it from its help, docs and real output. It SHALL also say: stay read-only toward the tracker unless the user's own rules say otherwise, stop and ask the user to log in again if authentication fails, put a time limit on every external command, and check that site and project match the hint.

**Decisions**: D184, D186, D188

#### Scenario: Authentication fails

- **GIVEN** an expired login in the user's tracker tool
- **WHEN** the agent reads a ticket
- **THEN** the skill's rule is to stop and ask the user to log in again, and never to work around it
