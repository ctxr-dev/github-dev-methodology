## Purpose

This capability fixes the structural keys and the built-in defaults of the registry: what Calmer does when the user answers nothing, which keys are never asked, and what the five lock keys start at. The question texts, the menu and the cards belong to the init capabilities; this capability holds only the keys and their defaults.

## ADDED Requirements

### Requirement: The structural keys have fixed defaults

The registry SHALL hold the structural keys `profile` (default `branches-only`), `tracker.kind` (`none`, `github` or `other`; default `none`), an optional free-text `tracker.hint`, `provider.github.hosts` (default `[github.com]`) and `active`, which may live on the repository layer only. `provider.github.hosts` SHALL be asked once, at the user's defaults.

**Decisions**: D169, D187, D204, D129

#### Scenario: A fresh machine

- **GIVEN** no layer file
- **WHEN** the structural keys are resolved
- **THEN** the profile is `branches-only`, the tracker kind is `none` and the hosts are `github.com` only

#### Scenario: active on a wrong layer

- **GIVEN** a request to set `active` on the global layer
- **WHEN** `config set` runs
- **THEN** it is refused as a wrong layer

### Requirement: The built-in defaults change as little as possible

The built-in defaults SHALL change only what is necessary, so that a user who answers nothing gets the defaults of the seven categories: work structure, task quality, pull requests, review, permissions and safety, transparency and worktrees.

**Decisions**: D123, D131

#### Scenario: Work structure and task quality

- **GIVEN** no override
- **WHEN** the defaults are read
- **THEN** the profile is `branches-only`, the tracker is none, the Epic fallback is the label, milestones are never, and done wording is commands and scenarios together, downgraded to commands for chores and docs, advisory, with no issue forms

#### Scenario: Pull requests and review

- **GIVEN** no override
- **WHEN** the defaults are read
- **THEN** the size check is advisory, the merge style is squash with a Conventional title, automatic releases are off, naming is Calmer's pattern with no Calmer name in it, the splitting guide is on, and review is off (CI only) with draft first on and 5 per person and a limit of 5 agent pull requests waiting, warning only

#### Scenario: Permissions, transparency and worktrees

- **GIVEN** no override
- **WHEN** the defaults are read
- **THEN** every action is `ask` every time, the bot scope is patch and minor with a 14-day wait and one required check, only bot threads are resolved, the write guard and Codex rules are on, the AI notice is hidden, the commit line is off, claims are advisory and no file is copied into a worktree

### Requirement: Default-only keys are never asked

The registry SHALL hold keys that are never asked: the round caps (2 for CI fixes, 3 for review), the 15-minute bot and report timeouts, the severity map, the API budget, the context pack size of 4,000 characters, and the bot login allowlist of the scoped merge (`dependabot[bot]`, `renovate[bot]`).

**Decisions**: D131, D087, D160

#### Scenario: A default-only key has no question

- **GIVEN** the registry
- **WHEN** the questions are listed
- **THEN** none belongs to a default-only key, and `config explain` still shows its value

### Requirement: The API budget, the pack size and the bot allowlist are rows pinned to the running constants

The registry SHALL hold the global-only rows `request.api_budget`, `context.pack_max_chars` (an integer from 500 to 16,000) and `merge.bot_logins`, and a test SHALL fail when a default differs from the constant that the code runs on. The context pack reads `context.pack_max_chars` through the config reader. The API budget and the bot allowlist are still read from their modules' constants in v2.0.0, a stated limit.

**Decisions**: D886, D131, D1317

#### Scenario: A row that drifts from its constant fails

- **GIVEN** the row `context.pack_max_chars` and the constant `PACK_MAX_CHARS`
- **WHEN** one of them changes alone
- **THEN** the registry test fails and names the key

#### Scenario: A pack size outside its bounds is refused

- **GIVEN** the row `context.pack_max_chars`
- **WHEN** `config set` gives 499 or 16001
- **THEN** it is refused with the bounds and nothing is written

### Requirement: The five lock keys default to ask

The five lock keys `permissions.commit`, `permissions.push`, `permissions.pr`, `permissions.merge` and `permissions.auto_merge` SHALL default to `ask`. Each answer SHALL be `ask`, `scoped` or `never`, with no "always allow". A key added in a later version SHALL start at `ask` under every card.

**Decisions**: D131, D231, D232

#### Scenario: No always-allow value

- **GIVEN** a request to set `permissions.merge` to `always`
- **WHEN** the value is validated
- **THEN** it is refused as not one of `ask`, `scoped` or `never`

### Requirement: Resolving a person's thread is its own key

`permissions.resolve_person_threads` SHALL be a named key, allowed on every layer, kept out of the cards, and its default SHALL be that only bot threads are resolved. It SHALL govern `calmer pr round` only, and a direct resolve SHALL always ask.

**Decisions**: D237

#### Scenario: The default resolves bot threads only

- **GIVEN** the default value
- **WHEN** `pr round` plans the resolution of a person's thread
- **THEN** the thread is left open

### Requirement: The registry has no metrics key group

The registry SHALL hold no `metrics` key group in v2.0.0, so that a metrics category in v2.1 becomes category 8 with no renumbering of approved copy.

**Decisions**: D641

#### Scenario: A metrics key is refused

- **GIVEN** a registry file with a key `metrics.enabled`
- **WHEN** the registry test runs
- **THEN** it fails

### Requirement: The worktrees root is a global-only row that a terminal sets

The registry SHALL hold the row `worktrees.root`, a string at the global layer only, whose empty default means the `worktrees/` folder inside the Calmer home. `calmer config set` SHALL store the real path of an absolute folder and refuse a relative one. `set`, `unset` and the apply of a stored preview of either SHALL refuse the key under any client and without a terminal, and ask the user to run the command in their terminal.

**Decisions**: D852, D895

#### Scenario: A terminal sets the real path
- **GIVEN** a terminal and a folder `/Users/u/Calmer/worktrees` reached through a link
- **WHEN** the user runs `calmer config set --scope global worktrees.root <that folder>`
- **THEN** the home `config.json` records the real path

#### Scenario: A client cannot set or unset the root
- **GIVEN** a command that runs under a client, or without a terminal
- **WHEN** it runs `calmer config set --scope global worktrees.root <folder>` or `calmer config unset --scope global worktrees.root`
- **THEN** it exits with the refusal that asks the user to run the command in their terminal and the home `config.json` is unchanged

### Requirement: The worktrees root never overlaps the Calmer home

`calmer config set` SHALL refuse a worktrees root that is the Calmer home, lies inside it or holds it, say that the folder for working copies must be outside the Calmer home, and leave the home `config.json` unchanged. It SHALL accept the `worktrees/` folder of the home.

**Decisions**: D852, D895

#### Scenario: A folder that overlaps the home is refused
- **GIVEN** a terminal and a Calmer home at `/Users/dev/.calmer`
- **WHEN** the user runs `calmer config set --scope global worktrees.root /Users/dev/.calmer/work`
- **THEN** the command refuses and the home `config.json` is unchanged

#### Scenario: The legacy folder of the home is accepted
- **GIVEN** a terminal
- **WHEN** the user sets `worktrees.root` to the `worktrees/` folder inside the Calmer home
- **THEN** the command stores it
