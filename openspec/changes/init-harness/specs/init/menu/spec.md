## Purpose

The init menu is how a user chooses which Calmer settings to override at one layer: it shows only the questions that matter for the active profile, pre-fills every answer from the layer above, writes nothing for an answer that inherits, and keeps all texts in plain language.

## ADDED Requirements

### Requirement: Init runs at any layer and an empty selection is valid

`calmer init --layer global|org|repo` SHALL run at any layer, repo being the default inside a repository and global elsewhere; step 1 SHALL be a multi-select of the categories to override at that layer, and selecting nothing SHALL write the layer with no overrides, so that everything inherits.

**Decisions**: D124

#### Scenario: The default layer follows the folder

- **GIVEN** a folder inside a git repository, and another outside any repository
- **WHEN** `calmer init` runs in each with no `--layer`
- **THEN** the first edits the repo layer and the second edits the global layer

#### Scenario: An empty selection writes a layer with no overrides

- **GIVEN** no category is selected
- **WHEN** init finishes
- **THEN** the layer file holds no overrides and every key resolves from the layer above

### Requirement: The menu lists only categories that have a live question

`calmer init --menu --json` SHALL list only the categories that have at least one live question for the active profile, each marked "overridden here" or "inherited from <place>" with its effective value; once every category has registry rows, 5 categories SHALL be live on `branches-only`, 6 on `pr-only` (task quality needs work items) and 7 on the GitHub layouts, and a test SHALL pin the live categories of every built-in profile.

**Decisions**: D130, D202

#### Scenario: The default profile shows five categories

- **GIVEN** the profile is `branches-only`
- **WHEN** `init --menu --json` runs
- **THEN** five categories are listed and the "who did what" category holds only Q6.2

#### Scenario: A category with no live question is hidden

- **GIVEN** every question of a category requires a tracker and the profile has none
- **WHEN** `init --menu --json` runs
- **THEN** that category is not listed

### Requirement: Page 1 of the menu is fixed

The menu SHALL be returned as pages for the client's option limit by the pure function pages in core/init; page 1 SHALL be "Keep everything as is", "Permissions and safety", "Pull requests" and "More choices", where a client that shows only 3 options moves "Pull requests" to page 2, and later pages SHALL list the other live categories in menu order with "More choices" on every page but the last; OMP SHALL show one list.

**Decisions**: D252

#### Scenario: Page 1 holds the same four options on every profile

- **GIVEN** any built-in profile and an option limit of 4
- **WHEN** the menu is paged
- **THEN** page 1 is "Keep everything as is", "Permissions and safety", "Pull requests" and "More choices"

#### Scenario: A three-option client

- **GIVEN** an option limit of 3
- **WHEN** the menu is paged
- **THEN** "Pull requests" is on page 2

### Requirement: Keep everything as is is the empty selection

"Keep everything as is" SHALL be the empty selection: it SHALL end the menu on page 1 with no second page and write a layer with no overrides; ticked together with categories it SHALL be ignored and the agent SHALL say so in one line.

**Decisions**: D124, D252

#### Scenario: It ends the menu

- **GIVEN** the user picks "Keep everything as is" alone
- **WHEN** the answer is applied
- **THEN** no second page is shown and the layer holds no overrides

#### Scenario: It is ignored beside categories

- **GIVEN** the user ticks it together with "Pull requests"
- **WHEN** the answer is applied
- **THEN** the pull request questions are asked and the agent says in one line that the first option was ignored

### Requirement: Questions go through the client's native question tool

The agent SHALL ask each question with the client's native question tool and then call `calmer init` with flags; options beyond the client limit SHALL use a first page and "More choices", and with no question tool the same text SHALL be printed as a numbered list; subagents cannot ask, so questions SHALL go through the main thread.

**Decisions**: D074, D127, D164

#### Scenario: A client with no question tool

- **GIVEN** a client that has no native question tool
- **WHEN** init needs an answer
- **THEN** the same question and options are printed as a numbered list

### Requirement: The first option of every question inherits

`init --categories a,b --questions --json` SHALL emit only the questions of those categories, with texts from the registry; the first option SHALL inherit ("Keep what <place> uses: <value>", or "Use Calmer's default: <value>" the first time), and a question already overridden here SHALL offer to inherit again, which deletes the key from this layer; the places read "your defaults", "organization" and "project".

**Decisions**: D085, D125, D126, D207

#### Scenario: The first run

- **GIVEN** no layer above sets the key
- **WHEN** its question is emitted
- **THEN** the first option reads "Use Calmer's default: <value>"

#### Scenario: Inherit again

- **GIVEN** the key is overridden at this layer
- **WHEN** its question is emitted and the first option is chosen
- **THEN** the key is deleted from this layer

### Requirement: Answers are English option ids and write overrides

`init --answers <json>` SHALL write the overrides, take English option ids only (only display text is translated) and reject text that is not an option id; any option other than the first SHALL save an override here even when its value equals the inherited one, and that override SHALL stay fixed when a place above changes.

**Decisions**: D085, D168

#### Scenario: An answer with display text is rejected

- **GIVEN** an answer that holds an option's display text instead of its id
- **WHEN** `init --answers` runs
- **THEN** it exits non-zero and writes nothing

#### Scenario: An override equal to the inherited value is kept

- **GIVEN** the user picks a non-first option whose value equals the inherited one
- **WHEN** the layer above later changes the key
- **THEN** this layer's value is unchanged

### Requirement: Re-running init shows the current state

Re-running `calmer init` on a layer SHALL read every layer and show the same menu with what is overridden here, what is inherited and from where, and the effective value; a category with no overrides left SHALL NOT be pre-checked.

**Decisions**: D126

#### Scenario: A category loses its last override

- **GIVEN** every override of a category was set to inherit again
- **WHEN** init is re-run
- **THEN** that category is listed and not pre-checked

### Requirement: Work, task, pull request and transparency questions are conditional

Q1.2 SHALL be asked only when the org has no Epic type; Q1.4 only on `branches-only`; Q1.4.1 only after "Another tracker" or on `pr-only`; Q1.5 and Q1.5.1 only at your defaults; Q3.2 only when GitHub allows more than one merge method; Q3.7 only when Q3.1 is not "No limit"; Q1.2 and Q3.2 SHALL be skipped at the global layer; Q6.2 SHALL be asked on its own on every profile.

**Decisions**: D130, D229

#### Scenario: Merge style with one allowed method

- **GIVEN** GitHub allows only squash merges
- **WHEN** the pull request questions are emitted
- **THEN** Q3.2 is not among them

#### Scenario: Q6.2 on the default profile

- **GIVEN** the profile is `branches-only`
- **WHEN** the transparency questions are emitted
- **THEN** only Q6.2 is asked, with the first option "Use Calmer's default: The tool's own line"

### Requirement: Review and permission questions are conditional

Q4.2 to Q4.6, Q4.8 and Q4.9 SHALL be asked only when reviews are on, and Q4.3 SHALL list only the kinds human, team and bot; Q5.1 to Q5.4 and Q5.7 only after "Your own mix" in Q5.0; Q5.7 and Q5.8 also need a change host and SHALL be inert on `branches-only`; Q5.8 only while `permissions.pr` is not `never`; Q5.6 only when the Codex folder exists.

**Decisions**: D163, D220, D229, D575

#### Scenario: Reviews are off

- **GIVEN** Q4.1 is "off (CI only)"
- **WHEN** the review questions are emitted
- **THEN** Q4.2 to Q4.6, Q4.8 and Q4.9 are not among them

#### Scenario: A card is chosen

- **GIVEN** Q5.0 is answered with a card
- **WHEN** the permission questions are emitted
- **THEN** Q5.1 to Q5.4 and Q5.7 are not asked

#### Scenario: No change host

- **GIVEN** the profile is `branches-only`
- **WHEN** Q5.7 and Q5.8 are evaluated
- **THEN** both are inert

### Requirement: Init stores the node id of an added reviewer

When the user adds a reviewer in the loop "Add another reviewer?" (kinds human, team and bot), init SHALL get its node id from one read (`gh api users/<login>`, or the endpoint of the team) and store it with `who`.

**Decisions**: D163

#### Scenario: A person is added

- **GIVEN** the user adds the login `octocat` as a reviewer
- **WHEN** init stores the reviewer
- **THEN** the node id from the one read is stored with `who`

### Requirement: The menu has seven categories with stable ids

The menu SHALL have seven categories, Q1 work structure, Q2 task quality, Q3 pull requests, Q4 review, Q5 permissions and safety, Q6 transparency and Q7 worktrees; the ids Q1 to Q7 SHALL stay stable, the menu SHALL list no category 8, and the registry copy SHALL hold no metrics text (the approved copy file still holds the retired Q8.1 text until the owner removes it).

**Decisions**: D130, D641

#### Scenario: No metrics category

- **GIVEN** any built-in profile
- **WHEN** `init --menu --json` runs
- **THEN** no category 8 is listed, not even an inert one

### Requirement: The built-in defaults of categories 1 to 4

Without an answer the defaults SHALL be: layout `branches-only`, no tracker, label fallback, milestones never, `github.com` only; commands and scenarios as the done wording, advisory task checks, no issue forms; size advisory, squash with a Conventional title, releases off, naming without any Calmer name, splitting guide on; reviews off (CI only), draft first, 5 per person, a limit of 5 waiting agent pull requests with a warning only.

**Decisions**: D120, D161, D162, D165, D166, D211

#### Scenario: A fresh install

- **GIVEN** no layer holds an override
- **WHEN** the effective values are resolved
- **THEN** they equal the defaults of categories 1 to 4

### Requirement: The built-in defaults of categories 5 to 7

Without an answer the defaults SHALL be: every action ask every time, pull request steps included; bot scope patch and minor with a waiting period of 14 days and one required check; only bot threads resolved; write guard on; Codex rules on; AI notice hidden, commit line off, claims advisory; no extra worktree files (a project's own `.worktreeinclude` is still read).

**Decisions**: D033, D120, D158, D159, D160, D237

#### Scenario: A fresh install

- **GIVEN** no layer holds an override
- **WHEN** the effective values are resolved
- **THEN** every authority key is `ask`, the commit line is off and the AI notice is hidden

### Requirement: Init never asks the default-only keys

The round caps (2 CI-fix and 3 review), the 15-minute bot and report timeouts, the severity map, the API budget, the context pack size of 4,000 characters and the bot login allowlist of the scoped merge (`dependabot[bot]`, `renovate[bot]`) SHALL be default-only keys that init never asks; `provider.github.hosts` SHALL be asked once, at your defaults.

**Decisions**: D120

#### Scenario: No question for a default-only key

- **GIVEN** any profile
- **WHEN** all questions are emitted
- **THEN** none of them sets a round cap, a timeout, the severity map, the API budget or the allowlist

### Requirement: Init copy is plain language and frozen as a deliverable

Every category, question and option SHALL explain itself to a reader who knows none of Calmer's terms; the texts SHALL live in the registry, be reviewed as a deliverable and be frozen in `tests/fixtures/copy/approved.md`, and a copy-lint test SHALL ban the terms that the approved copy lists as avoided ("posture", "preset", "authority" and "scope" among them).

**Decisions**: D135, D157, D207

#### Scenario: An avoided term in a text

- **GIVEN** a registry text that contains "preset"
- **WHEN** the copy-lint test runs
- **THEN** it fails and names the text

#### Scenario: Copy equals the approved copy

- **GIVEN** the registry texts
- **WHEN** they are compared with the approved copy file
- **THEN** every approved text is present and unchanged

### Requirement: Canonical copy is English and the agent speaks the user's language

The canonical texts SHALL be English and all repository files and docs SHALL stay English; the skill SHALL tell the agent to present questions in the user's conversation language, while option ids and stored values stay English.

**Decisions**: D168

#### Scenario: A user who writes in another language

- **GIVEN** the user's conversation language is not English
- **WHEN** the agent asks an init question
- **THEN** the display text is translated and the option ids sent to `--answers` are the English ids
