## Purpose

Calmer's commands reach the user through the surfaces of each client: slash commands on Claude Code and OMP and thin skills on Codex. A script generates every surface from one declaration per command, so no second command table exists and no client lacks a command.

## ADDED Requirements

### Requirement: The same ten user commands exist in every client

The user commands SHALL be the same ten in every client: init, status, work, plan, pr, merge, release, config, cleanup and doctor, each running the CLI form given in the scenario; those that need a tracker SHALL be marked `github`.

**Decisions**: D095

#### Scenario: The command forms

- **GIVEN** the ten surfaces
- **WHEN** their CLI forms are listed
- **THEN** they are `init`; `status [--json]`; `work <key> [--brief-file]`; `plan sync <manifest>` after the skill's short grill (`github`); `pr check`, `pr request-reviews`, `pr watch` and `pr round` (`github`); `merge <n>` (`github`); `release [<key>]`; `config get`, `set`, `explain` and `move`; `cleanup` then `cleanup --apply <preview-id>`; `doctor [--json]`

#### Scenario: A profile without a tracker

- **GIVEN** a profile with no `github` tracker
- **WHEN** the `merge` surface is considered
- **THEN** it is marked as needing `github`

#### Scenario: Cleanup is two steps

- **GIVEN** the `cleanup` surface
- **WHEN** it runs
- **THEN** it first prints a preview and then applies only with `--apply <preview-id>`

### Requirement: Split and contribute are explicit-only, and some commands have no slash surface

`split` and `contribute` SHALL be the two additional commands, both explicit only; `drift` SHALL be a CLI command and a skill flow offered from the session notice, `secrets` SHALL be a CLI command only typed by the user in a terminal, and `config guard off` and `config guard on` SHALL be CLI commands only, none of the three having a slash surface.

**Decisions**: D095, D096

#### Scenario: Secrets has no surface

- **GIVEN** the generated surfaces
- **WHEN** they are listed
- **THEN** none exists for `secrets`, `drift` or `config guard`

### Requirement: Surface names are namespaced per client

Claude Code SHALL expose `/calmer:<cmd>` from the plugin's command files and OMP `/calmer-<cmd>` as extension commands. Codex SHALL expose thin skills `calmer-<cmd>` in the plugin's one `plugins/calmer/skills/` folder, because its manifest takes one skills path, invoked as `$calmer:calmer-<cmd>`. OMP's `init` SHALL use the native form dialog guarded by `ctx.hasUI` with safe defaults preselected and a numbered list without a UI.

**Decisions**: D096

#### Scenario: OMP init with no UI

- **GIVEN** OMP runs with no UI
- **WHEN** `/calmer-init` is used
- **THEN** the questions appear as a numbered list

#### Scenario: Codex has no slash commands

- **GIVEN** a Codex install
- **WHEN** the skills are listed
- **THEN** one `calmer-<cmd>` skill exists for each surfaced command

#### Scenario: Codex thin skills share the one skills folder
- **GIVEN** a Codex install and wave-0 fixture tests/fixtures/live/clients/item-07-codex.json, where only `$<plugin>:<skill>` injected a plugin skill
- **WHEN** the thin skills are listed
- **THEN** every `calmer-<cmd>` skill sits in `plugins/calmer/skills/` beside `calmer`, no other skills folder exists, and the generated text names the call `$calmer:calmer-<cmd>`, since a name without the `calmer:` prefix does not inject the skill

### Requirement: One generator makes every surface from the command's meta

`tests/tools/gen/surfaces.mjs` SHALL generate every surface and its description from the `meta{description, surfaces, needs}` that each command file exports, with no second command table and no file that every slice must edit; `validate release` SHALL fail when a command lacks any of the three surfaces unless its `meta` says `surfaces: none` and its name is on the list of 16 in the check: `drift`, `secrets`, the five `pr-*` commands covered by the `pr` surface, and nine CLI helpers.

**Decisions**: D096, D097, D1010

#### Scenario: A command with no surface and no exemption

- **GIVEN** a command whose `meta` omits a Codex surface and does not say `surfaces: none`
- **WHEN** `validate release` runs
- **THEN** it fails and names the command and the missing surface

#### Scenario: A command says none and is not on the list

- **GIVEN** a command whose `meta` says `surfaces: none` and whose name is not on the list of 16
- **WHEN** `validate release` runs
- **THEN** it fails and names the command, and it also fails for a name on the list that has no command or whose `meta` no longer says none

#### Scenario: A new command

- **GIVEN** a new command file with a `meta`
- **WHEN** the generator runs
- **THEN** its three surfaces appear with no other file edited

### Requirement: The helper subagents of v1 are not shipped

Calmer v2.0.0 SHALL ship no helper subagents (explorer, plan-reviewer, implementation-auditor) on any client.

**Decisions**: D098, D113

#### Scenario: The plugin contents

- **GIVEN** the packed plugin
- **WHEN** its agent files are listed
- **THEN** none of the three exists

### Requirement: Help is tiered

The skill's quick reference SHALL list only the everyday commands; maintenance commands SHALL appear in `calmer help --all` and in the error messages that point to them.

**Decisions**: D099

#### Scenario: The everyday commands

- **GIVEN** the tiering
- **WHEN** the quick reference is read
- **THEN** it lists init, status, work, release, adopt, cleanup, plan sync, pr check, pr request-reviews, pr watch, pr round, pr read, merge, config get and set, doctor, drift, contribute and validate

#### Scenario: The maintenance commands

- **GIVEN** the tiering
- **WHEN** the maintenance commands are listed
- **THEN** they are `worktrees add|list|repair`, `config explain|move|guard off|guard on`, `doctor --all`, `iterations extend`, `stack status`, `secrets allow|off|scan` and `validate release`

#### Scenario: Default help

- **GIVEN** the skill quick reference
- **WHEN** its commands are listed
- **THEN** no maintenance command is among them

#### Scenario: Full help

- **GIVEN** `calmer help --all`
- **WHEN** it runs
- **THEN** the maintenance commands are listed
