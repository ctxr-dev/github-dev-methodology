## Purpose

Calmer helps an agent split a large change into reviewable pieces in two optional ways: a reference document that is read only when a size warning points to it, and an explicit command that prints a slice plan from the task's scenarios. Both are defaults that give way to the user's own rules, and the user can switch the guidance off at init.

## ADDED Requirements

### Requirement: The split reference is read only when a size warning points to it

The splitting reference document SHALL be about 120 lines and read only when a size warning points to it. Its first lines SHALL give the precedence: the user's request, then the repo's rules and the user's skills (`AGENTS.md`, `CONTRIBUTING.md`, the pull request template), then Calmer's size setting, then this default method. Its wording says "default" and "if you have no rule of your own", never MUST or NEVER.

**Decisions**: D151, D021

#### Scenario: The precedence comes first

- **GIVEN** the generated reference
- **WHEN** its first lines are read
- **THEN** they list the four levels of precedence in order

#### Scenario: No forced wording

- **GIVEN** the reference text
- **WHEN** the copy test scans it for MUST and NEVER
- **THEN** it finds none

### Requirement: The user can switch the guidance off

One init question in Pull requests, "Should Calmer guide your agent on how to split a big change?", SHALL offer Yes (default) and "No, I have my own way"; "no" stores `splitting.guide = off`, the same row the overlap question writes, and off injects nothing anywhere.

**Decisions**: D151

#### Scenario: Off injects nothing

- **GIVEN** `splitting.guide` set to `off`
- **WHEN** the session context and the skill surfaces are built
- **THEN** no splitting text appears in any of them

### Requirement: The session context carries at most two lines about splitting

The session context SHALL carry at most 2 lines about splitting, and none when `splitting.guide` is `off`.

**Decisions**: D151

#### Scenario: The line budget holds

- **GIVEN** `splitting.guide` on
- **WHEN** the session context is built
- **THEN** it holds at most 2 splitting lines

### Requirement: Doctor lists the user's own size rules read-only

`doctor` SHALL list, read-only, the size rules found near "pull request" in the user's files and in skills named like split or stack, so the user sees what Calmer defers to.

**Decisions**: D151

#### Scenario: A rule in AGENTS.md is listed

- **GIVEN** an `AGENTS.md` that says "one PR per pair of scenarios"
- **WHEN** `doctor` runs
- **THEN** it lists that rule and changes no file

### Requirement: The split command is explicit only and prints a slice plan

`/calmer:split` (Claude Code), `/calmer-split` (OMP) and the skill `calmer-split` (Codex) SHALL be explicit only (`disable-model-invocation: true`; `allow_implicit_invocation: false`), and print a slice plan from the task's scenarios.

**Decisions**: D151

#### Scenario: The command is never auto-invoked

- **GIVEN** the generated surfaces of the three clients
- **WHEN** their frontmatter is read
- **THEN** each carries the explicit-only setting of its client

#### Scenario: A task with six scenarios

- **GIVEN** a task file with six scenarios
- **WHEN** the split command runs
- **THEN** it prints a slice plan that groups the scenarios into slices

### Requirement: Splitting is proven by an eval before release

Before release the eval G3 SHALL prove it: in a toy repo with a strict limit and a six-scenario task, each client's agent splits it into at least 2 slices that each pass their `VERIFY:`, and with a different splitting rule in `AGENTS.md` the agent follows `AGENTS.md`.

**Decisions**: D152, D151

#### Scenario: AGENTS.md wins over the default

- **GIVEN** the variant with a splitting rule in `AGENTS.md`
- **WHEN** the agent splits the task
- **THEN** it follows the rule of `AGENTS.md`
