## Purpose

On Codex a failed hook lets a call through, so Calmer adds a derived rules file that holds the few locks a prefix rule can express exactly; this capability defines what init writes into it, when it is re-rendered and how Codex locks are labelled until their canary is green.

## ADDED Requirements

### Requirement: The Codex rules file is written by init after a yes

`calmer init` SHALL write `~/.codex/rules/calmer.rules` only when the Codex folder exists, only after the user's yes at Q5.6 (default on, shown at init, declinable) and after a preview; its content SHALL be derived from the settings and not asked, and `config set` SHALL re-render it when a global `permissions.*` entry changes.

**Decisions**: D069, D086, D229

#### Scenario: The user declines

- **GIVEN** the Codex folder exists and the user answers no at Q5.6
- **WHEN** init finishes
- **THEN** no rules file is written

#### Scenario: A global entry changes

- **GIVEN** a rules file written by init
- **WHEN** a global `permissions.push` entry changes to `never`
- **THEN** `config set` re-renders the file with the push rule

### Requirement: Merge rules follow any global merge entry

When the user set `permissions.merge` or `permissions.auto_merge` in the global layer, with any value, the rules file SHALL hold `forbidden` prefix rules for the merge-class commands and a `prompt` rule for `calmer … merge`, because a `scoped` merge on Codex goes through `calmer merge`.

**Decisions**: D242

#### Scenario: A global scoped merge

- **GIVEN** a global `permissions.merge` of `scoped`
- **WHEN** the file is rendered
- **THEN** raw `gh pr merge` is `forbidden` and `calmer … merge` is `prompt`

#### Scenario: No global merge entry

- **GIVEN** no global merge or auto-merge entry
- **WHEN** the file is rendered
- **THEN** it holds no merge rule

### Requirement: The allowlist command is forbidden whenever the file exists

Whenever the rules file exists it SHALL hold one `forbidden` prefix rule for `calmer secrets allow` in its short and long forms, rendered with the plugin's real path, so that on Codex the user types that command in a terminal outside the client.

**Decisions**: D242

#### Scenario: A file with no other rule

- **GIVEN** a rules file rendered for an install with no global entry
- **WHEN** its content is read
- **THEN** it holds the one `calmer secrets allow` rule

### Requirement: Commit, push and pull request rules come only from a global never

The rules file SHALL hold `forbidden` rules for commit, push and pull request steps only from a global `never` (the prefixes `git commit` and `git push`, and for pull request steps `gh pr create`, `gh pr ready`, `gh pr comment`, `gh pr review`, `gh pr edit`, `gh pr close` and `gh run rerun`); a global `ask` or `scoped` SHALL produce no rule, because a prefix rule cannot express a scope, and a project's `never` SHALL stay with the hook.

**Decisions**: D229, D242

#### Scenario: A Balanced card

- **GIVEN** global `permissions.push` and `permissions.pr` of `scoped`
- **WHEN** the file is rendered
- **THEN** it holds no push or pull request rule

#### Scenario: A global never for pull request steps

- **GIVEN** a global `permissions.pr` of `never`
- **WHEN** the file is rendered
- **THEN** it holds `forbidden` rules for the seven pull request forms

### Requirement: The rules path ignores the plugin version and is checked

`init` SHALL write the path in the rules file without the plugin's version folder where the client offers such a path, and `doctor` and the session banner SHALL compare the path in the rules with the running plugin root and be red on a difference.

**Decisions**: D242

#### Scenario: The plugin is updated

- **GIVEN** a rules file written before an update
- **WHEN** the plugin root changes to a new version folder and the client offers a path without it
- **THEN** the written path still matches and `doctor` stays green

#### Scenario: A path that differs

- **GIVEN** a rules path that names another plugin root
- **WHEN** `doctor` runs
- **THEN** it is red

### Requirement: The rules apply everywhere, and doctor says so

Because the file applies in every repository Codex works in, `doctor` SHALL print "Codex rules apply in every project on this machine" and, when merge rules are present, "Codex rules block raw `gh pr merge` in all repos; a `scoped` in-scope merge on Codex goes through `calmer merge`, which asks first"; the README SHALL tell the user to delete the file by hand when uninstalling the Codex plugin.

**Decisions**: D197, D242

#### Scenario: Merge rules present

- **GIVEN** a rules file with merge rules
- **WHEN** `doctor` runs
- **THEN** both lines are printed

### Requirement: Each answer set is rendered by a separate test

A test SHALL render the file for each answer set, because the real-launcher matrix cannot see it: no global entry gives no rule beyond the allowlist rule; a global merge or auto-merge entry of any value gives the merge rules and the `prompt` rule; a global `push` or `pr` of `scoped` or `ask` gives no rule; a global `never` gives the forbidden rules for that action; a project `never` gives none.

**Decisions**: D242

#### Scenario: A project never

- **GIVEN** a repository layer with `permissions.commit` of `never` and no global entry
- **WHEN** the file is rendered
- **THEN** it holds no commit rule

### Requirement: Codex locks are best-effort until a hook has fired and the canary is green

Codex hooks need the owner's trust in `/hooks` after install and after every plugin update; until a hook fires and the canary is green on the machine, `doctor` and the README SHALL label Codex locks, and the Balanced and Solo cards there, "best-effort"; the release SHALL wait for the green Codex hook proof and, if no hook ever fires, stay blocked while the agent comes to the owner with options.

**Decisions**: D201, D218, D242

#### Scenario: No hook has fired

- **GIVEN** a Codex install whose canary has not run
- **WHEN** `doctor` runs
- **THEN** Codex locks are labelled "best-effort"
