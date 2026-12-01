## Purpose

The size check tells the developer when a change is too big to review, before a pull request exists and after it. The splitting guide is a default method that helps only when the developer has no rule of their own, and it is read only when a size warning points to it.

## ADDED Requirements

### Requirement: Size check: it runs on the working diff and on the pull request

The size check SHALL run on the working diff before a pull request exists and on the pull request afterwards, name the largest files, and honour the declared exclusions for tool-made files.

**Decisions**: D021, D151

#### Scenario: A big diff names its largest files

- **GIVEN** a working diff with one file of 300 changed lines and several small ones
- **WHEN** `calmer pr check` runs before any pull request exists
- **THEN** it names the 300-line file first

#### Scenario: A declared exclusion is not counted

- **GIVEN** a lockfile declared as a tool-made exclusion
- **WHEN** the size is counted
- **THEN** the lockfile's lines are not in the total

### Requirement: Size check: warn mode warns and says more when louder

In the mode `warn` (the answer "Warn only" of the init question) the check SHALL warn above 200 changed lines or 10 files and say so louder above 400 lines or 20 files. It SHALL never change an exit code.

**Decisions**: D021

#### Scenario: Just over the first limit

- **GIVEN** `warn` and a change of 250 lines in 5 files
- **WHEN** the check runs
- **THEN** it warns and exits 0

#### Scenario: Over the louder limit

- **GIVEN** `warn` and a change of 500 lines
- **WHEN** the check runs
- **THEN** it prints the louder warning and exits 0

### Requirement: Size check: block mode exits 3 and refuses the merge

In the mode `block` (the answer "Block above the limit") the check SHALL exit 3 above 400 changed lines or 20 files, and `calmer merge` SHALL refuse such a pull request.

**Decisions**: D021

#### Scenario: A block check over the limit

- **GIVEN** `block` and a change of 21 files
- **WHEN** the check runs
- **THEN** it exits 3

### Requirement: Size check: off is silent

In the mode `off` (the answer "No limit") the check SHALL print nothing and exit 0.

**Decisions**: D021

#### Scenario: No limit

- **GIVEN** size mode `off` and a change of 5000 lines
- **WHEN** the check runs
- **THEN** it prints nothing and exits 0

### Requirement: Splitting guide: the precedence comes first and the wording is a default

The splitting reference SHALL be read only when a size warning points to it, and its first lines SHALL give the precedence: the user's request, then the repository's rules and the user's skills (`AGENTS.md`, CONTRIBUTING.md, the pull-request template), then Calmer's size setting, then this default method. It SHALL say "default" and "if you have no rule of your own" and never MUST or NEVER.

**Decisions**: D151

#### Scenario: The reference opens with the precedence

- **GIVEN** the splitting reference
- **WHEN** its first lines are read
- **THEN** they list the four levels in that order

#### Scenario: No forbidden wording

- **GIVEN** the splitting reference
- **WHEN** the wording check runs
- **THEN** it finds no MUST or NEVER

### Requirement: Splitting guide: one init question turns it off

The category Pull requests SHALL ask "Should Calmer guide your agent on how to split a big change?" with the answers yes (default) and "No, I have my own way". The answer no SHALL store `splitting.guide = off`, and off SHALL inject nothing anywhere. The question is skipped when the size limit is "No limit".

**Decisions**: D151

#### Scenario: Off injects nothing

- **GIVEN** `splitting.guide = off`
- **WHEN** the session context and the size warning are built
- **THEN** neither mentions the splitting guide

### Requirement: Splitting guide: doctor lists the user's own size rules

`doctor` SHALL list, read-only, the size rules found near "pull request" in the user's files and in skills named like split or stack. SessionStart SHALL carry at most 2 lines about the guide.

**Decisions**: D151

#### Scenario: A rule in AGENTS.md is listed

- **GIVEN** an `AGENTS.md` line "keep pull requests under 300 lines"
- **WHEN** `doctor` runs
- **THEN** it lists that line and writes nothing
