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

### Requirement: A question names the registry row it answers

Each question that init asks SHALL name the one registry row it answers, by `key` in `plugins/calmer/skills/calmer/assets/registry/copy/structure.json` or by the `copy` link of the row, and the two SHALL never name different rows. An answer SHALL store the option id as the value of the row, or the entry of the question's `values` map for that id.

**Decisions**: D085, D168

#### Scenario: An id that the row stores under another word

- **GIVEN** Q3.7 and the row `splitting.guide`, which holds `on` or `off`
- **WHEN** `init --answers` gives Q3.7 "no" and later Q3.7 "yes"
- **THEN** the layer holds `splitting.guide` "off" and then "on", and the answer "on" is refused as an option id

### Requirement: The questions that later changes added are bound

Q1.3, Q2.1, Q2.2, Q2.3, Q3.7 and Q4.8 SHALL be bound to `plan.milestone`, `acceptance.form`, `readiness.mode`, `issue_forms.generate`, `splitting.guide` (`values`: `yes` to `on`, `no` to `off`) and `review.draft_first`.

**Decisions**: D162, D165, D207

#### Scenario: Work and task answers write their rows

- **GIVEN** the profile `flow` and no layer above sets the four keys
- **WHEN** `init --answers` gives Q1.3 "planned", Q2.1 "commands", Q2.2 "block" and Q2.3 "yes"
- **THEN** the repository layer holds `plan.milestone` "planned", `acceptance.form` "commands", `readiness.mode` "block" and `issue_forms.generate` "yes"

#### Scenario: Draft first at any layer

- **GIVEN** the profile `pr-only`
- **WHEN** `init --answers` gives Q4.8 "warn" at your defaults and Q4.8 "none" at the repository
- **THEN** each layer holds `review.draft_first` with that word, and the first option deletes it again

### Requirement: The review switch, the AI mode, the waiting limit and the write guard are bound

Q4.1 SHALL be bound to `review.enabled` (`ci-only` to false, `reviewers` to true), Q4.10 to `wip.review_queue` (`warn` to 5, `none` to `off`) and Q5.5 to `permissions.write_fence` (`block` to true, `allow` to false). Q4.7 SHALL write only the `bot` entry of `review.mode` (`advice` to `advisory`, `must-fix` to `gate`, `approval` to `approvals_count`) beside the entries that the layer already holds.

**Decisions**: D030, D108, D131, D161, D991

#### Scenario: The review switch

- **GIVEN** the profile `pr-only`
- **WHEN** `init --answers` gives Q4.1 "reviewers" and later Q4.1 "ci-only"
- **THEN** the repository layer holds `review.enabled` true and then false, and the first option deletes the key

#### Scenario: The AI review mode keeps the other entries

- **GIVEN** the repository layer holds `review.mode` `{ "human": "advisory" }`
- **WHEN** `init --answers` gives Q4.7 "approval", and later the first option of Q4.7
- **THEN** the layer holds `{ "human": "advisory", "bot": "approvals_count" }` and then `{ "human": "advisory" }`, and the key is deleted when `bot` was the only entry

#### Scenario: An entry that a place above holds

- **GIVEN** the organization holds the `bot` entry "gate" and the repository holds `human` only
- **WHEN** the repository's Q4.7 is emitted
- **THEN** the first option reads "Keep what <organization> uses: Must fix first" and the question is not marked overridden here

#### Scenario: The write guard is an authority change

- **GIVEN** any profile
- **WHEN** `init --answers` gives Q5.5 "allow"
- **THEN** nothing is written until `--apply`, and then `permissions.write_fence` is false

### Requirement: An option can take a typed whole number

A question SHALL name in `takes` the option that is answered with a typed number, and its emitted option SHALL carry `input: "number"`. Q4.10 "number" SHALL be answered with `{ "question": "Q4.10", "option": "number", "text": "7" }`. The text SHALL be digits only and a safe integer; an answer without it, with other text, or typed on an option that takes none SHALL be refused with nothing written, and the row's schema refuses 0.

**Decisions**: D161

#### Scenario: A typed number

- **GIVEN** the profile `pr-only`
- **WHEN** `init --answers` gives Q4.10 "number" with the text "7" at the organization
- **THEN** the organization layer holds `wip.review_queue` 7, and the repository's first option reads "Keep what <organization> uses: 7"

#### Scenario: Text that is not a number

- **GIVEN** the answers Q4.10 "number" with "seven", "2.5", "0", "-3" or no text, and Q4.10 "warn" with the text "9"
- **WHEN** `init --answers` runs
- **THEN** each exits non-zero and writes nothing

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

Q4.2 to Q4.6.1, Q4.8 and Q4.9 SHALL be asked only when reviews are on, and Q4.3 SHALL list only the kinds human, team and bot; Q4.1, Q4.7 and Q4.10 SHALL be asked with reviews off; Q5.1 to Q5.4 and Q5.7 only after "Your own mix" in Q5.0; Q5.7 and Q5.8 also need a change host and SHALL be inert on `branches-only`; Q5.8 only while `permissions.pr` is not `never`; Q5.6 only when the Codex folder exists.

**Decisions**: D163, D220, D229, D575

#### Scenario: Reviews are off

- **GIVEN** Q4.1 is "Automatic checks only"
- **WHEN** the review questions are emitted
- **THEN** Q4.2 to Q4.6.1 and Q4.8 carry the condition that Q4.1 is "reviewers", Q4.7 and Q4.10 carry none, and an answer to a question whose condition fails is refused with nothing written

#### Scenario: Every gate names a question that has a row

- **GIVEN** the registry that ships
- **WHEN** the conditions of the structure are checked
- **THEN** each one names a question that has a row, so no condition is left unapplied

#### Scenario: A card is chosen

- **GIVEN** Q5.0 is answered with a card
- **WHEN** the permission questions are emitted
- **THEN** Q5.1 to Q5.4 and Q5.7 are not asked

#### Scenario: No change host

- **GIVEN** the profile is `branches-only`
- **WHEN** Q5.7 and Q5.8 are evaluated
- **THEN** both are inert

### Requirement: Init stores the node id of an added reviewer

When the user adds a reviewer in the loop "Add another reviewer?" (kinds human, team and bot), init SHALL get its node id from one read (`gh api users/<login>`, or the endpoint of the team) once the answers pass every check, and store it with `who`; a name whose read returns no id SHALL be stored without an id, and the answer SHALL say that the reviewer is unavailable and that adding the reviewer again stores its id.

**Decisions**: D163

#### Scenario: A person is added

- **GIVEN** the user adds the login `octocat` as a reviewer
- **WHEN** init stores the reviewer
- **THEN** the node id from the one read is stored with `who`

#### Scenario: GitHub does not know the name

- **GIVEN** the user adds the logins `dana-lead` and `ghost`, and the read of `ghost` returns no id
- **WHEN** init stores the reviewers
- **THEN** `dana-lead` is stored with its id, `ghost` without one, and the answer names `ghost` as unavailable with the step that fixes it

### Requirement: The reviewer questions build one reviewer map

Q4.2 to Q4.6.1 SHALL be the sub-questions of the one object row `review.reviewers`, which no single option id can fill. The structure SHALL name that row by `key` in each of them and the part each one gives by `builds` (`choice`, `kind`, `who`, `when`, `paths` and `more`), and one module of the init flow SHALL assemble their answers into the map. The questions SHALL be asked at the organization and repository layers only, because the row has no global layer.

**Decisions**: D133, D163

#### Scenario: Your defaults

- **GIVEN** the profile `pr-only`
- **WHEN** the review questions are emitted at your defaults
- **THEN** Q4.2 to Q4.6.1 are not among them, and an answer to one of them is refused

### Requirement: Each reviewer becomes one entry

An entry SHALL be `{ kind, who, when }`, where `when` is `always` for "Every time", `fallback` for "Only if nobody asked" and `{ paths }` from Q4.6 for "Only for some files", and it SHALL pass the check that the reviewer planner applies to a stored entry. "Only Copilot" SHALL give the one `bot` entry of Copilot, and "These people" a `human` entry for each name that Q4.4 lists, separated by commas or lines.

**Decisions**: D133, D163

#### Scenario: Only Copilot

- **GIVEN** the profile `pr-only` and no reviewer set above
- **WHEN** `init --answers` gives Q4.2 "copilot"
- **THEN** `review.reviewers` holds one `bot` entry for Copilot with `when` "always"

#### Scenario: Two people for some files

- **GIVEN** the profile `pr-only`
- **WHEN** `init --answers` gives Q4.2 "people", Q4.4 "dana-lead, sam", Q4.5 "files" and Q4.6 "src/login/*" and "docs" on two lines
- **THEN** `review.reviewers` holds a `human` entry for each name, both with `when` `{ paths: ["src/login/*", "docs"] }`

### Requirement: The reviewer answers are one ordered list

The answers SHALL come as one ordered list in which each answer of Q4.6.1 ends one reviewer and Q4.2 is answered once, first; "Someone else" SHALL take the kind of each reviewer from Q4.3. An answer that does not fit SHALL be refused with nothing written and no `gh` read.

**Decisions**: D163, D207

#### Scenario: Another reviewer of another kind

- **GIVEN** Q4.2 "other", Q4.3 "team", Q4.4 "acme/security", Q4.5 "if-nobody" and Q4.6.1 "yes" are given
- **WHEN** Q4.3 "bot", Q4.4 "coderabbitai[bot]", Q4.5 "always" and Q4.6.1 "no" follow
- **THEN** the map holds the team entry with `when` "fallback" and then the bot entry with `when` "always", in the order answered

#### Scenario: An answer that does not fit is refused

- **GIVEN** a list that answers Q4.4 before Q4.2, names a team without an organization, repeats a name, or ends with Q4.6.1 "yes"
- **WHEN** `init --answers` runs
- **THEN** it exits non-zero, writes nothing, runs no `gh` read and names the answer that does not fit

### Requirement: A reviewer answer replaces the list of the places above

The map that init writes at a layer SHALL replace the reviewer list of the places above: a name that a place above holds and the answer does not keep SHALL be written as `null`, which removes it. "Nobody extra" SHALL write an empty map and the same `null` for every inherited name, and the first option SHALL delete the key from this layer.

**Decisions**: D126, D163

#### Scenario: The repository keeps one name of the organization

- **GIVEN** the organization lists `dana-lead` and `sam`
- **WHEN** the repository answers Q4.2 "people" with the name `sam`
- **THEN** the repository layer sets `dana-lead` to `null` and the effective list is `sam` only

#### Scenario: Nobody extra in a repository

- **GIVEN** the organization lists `dana-lead` and `sam`
- **WHEN** the repository answers Q4.2 "nobody"
- **THEN** the repository layer holds `null` for both names and the effective list is empty

### Requirement: Q4.2 shows the choice that the effective map makes

Q4.2 SHALL show the choice that the effective map makes: "Nobody extra" for no entry, "Only Copilot" for one Copilot entry, "These people" when every entry is `human` and "Someone else" for any other map, and its first option SHALL name that choice.

**Decisions**: D126, D163

#### Scenario: The first option names the organization's choice

- **GIVEN** the organization lists one bot that is not Copilot
- **WHEN** the repository's Q4.2 is emitted
- **THEN** the first option reads "Keep what <organization> uses: Someone else"

### Requirement: The menu has seven categories with stable ids

The menu SHALL have seven categories, Q1 work structure, Q2 task quality, Q3 pull requests, Q4 review, Q5 permissions and safety, Q6 transparency and Q7 worktrees; the ids Q1 to Q7 SHALL stay stable, the menu SHALL list no category 8, and the registry copy SHALL hold no metrics text (the approved copy file still holds the retired Q8.1 text until the owner removes it).

**Decisions**: D130, D641

#### Scenario: No metrics category

- **GIVEN** any built-in profile
- **WHEN** `init --menu --json` runs
- **THEN** no category 8 is listed, not even an inert one

### Requirement: The epic marker and the per-person limit are bound

Q1.2 SHALL be bound to `plan.epic_marker` (`label` and `type`) and Q4.9 to `review.per_person_cap` (`warn` to 5, `none` to `off`, and `number` takes a typed whole number as in Q4.10). Q4.9 SHALL keep its condition that Q4.1 is `reviewers`, and Q1.2 SHALL be asked only where the epic type is missing.

**Decisions**: D132, D161, D165

#### Scenario: The epic marker

- **GIVEN** the profile `flow` and an organization without the Epic type
- **WHEN** `init --answers` gives Q1.2 "type" and later the first option
- **THEN** the repository layer holds `plan.epic_marker` "type" and then no value

#### Scenario: The per-person limit

- **GIVEN** reviews are on
- **WHEN** `init --answers` gives Q4.9 "none", "warn" and "number" with the text "3"
- **THEN** the repository layer holds `review.per_person_cap` `off`, 5 and then 3, and the text "0" is refused with nothing written

### Requirement: A category is listed from the rows of its name

The menu SHALL list a category when the registry holds a row whose `category` is the name that the category carries in `CATEGORIES` and the profile has that row's capabilities. The rows of Q5 SHALL be those named `permissions`, so that Q5.0 to Q5.8 are reachable on the registry that ships.

**Decisions**: D130

#### Scenario: The registry that ships

- **GIVEN** the registry that ships and the profile `flow`
- **WHEN** `init --menu --json` runs
- **THEN** the seven categories are listed, and page 1 offers "Permissions and safety"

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

### Requirement: Init checks the naming patterns it saves

When an init run writes a naming answer, or changes the merge style, the key pattern or the tracker so that a stored custom pattern is judged differently, init SHALL run the naming check on each affected pattern with the values in force after the run, and SHALL print the four previews and every warning and problem; a warning or a problem SHALL never stop the save. When git cannot be run, init SHALL say that the branch names were not checked against git's rules.

**Decisions**: D810

#### Scenario: A custom title without a type part under squash

- **GIVEN** the merge style is squash
- **WHEN** the user answers Q3.5 with the custom pattern `<title>`
- **THEN** init saves the pattern and prints the four previews and the warning that the title has no type: part

#### Scenario: A change of merge style

- **GIVEN** a custom title pattern without a type part is stored and the merge style is not squash
- **WHEN** the user changes the merge style to squash
- **THEN** init prints the warning for the stored pattern

#### Scenario: Git cannot be run

- **GIVEN** git cannot be run
- **WHEN** the user saves a custom branch pattern
- **THEN** init saves it and says the branch names were not checked against git's rules

### Requirement: Init asks once where the working copies live

A terminal `calmer init` with no recorded worktrees root and no work in the `worktrees/` folder of the Calmer home SHALL ask where Calmer keeps its working copies, with `Calmer/worktrees` in the account folder as the answer to Enter, and record the real path as `worktrees.root`. It SHALL refuse a relative answer and SHALL not ask under a client or without a terminal. A `worktrees/` folder that holds work SHALL be kept, with nothing moved and no root recorded.

**Decisions**: D852, D895, D1047

#### Scenario: Enter records the visible default
- **GIVEN** a terminal, no recorded root and an absent `worktrees/` folder in the Calmer home, or one that holds no work
- **WHEN** the user presses Enter at the question
- **THEN** the home `config.json` records the real path of `Calmer/worktrees` in the account folder

#### Scenario: A legacy folder that holds work is kept
- **GIVEN** a `worktrees/` folder in the Calmer home that holds a worktree
- **WHEN** `calmer init` runs in a terminal
- **THEN** it asks nothing, records no root, and says that the working copies stay where they are and nothing was moved

#### Scenario: A client run asks nothing
- **GIVEN** `calmer init` under a client, or without a terminal
- **WHEN** it runs
- **THEN** it asks no question about the folder and records no root

### Requirement: A legacy folder holds work only when something real is in it

`calmer init` SHALL read the `worktrees/` folder of the Calmer home as holding work when a file or link other than operating system junk lies in it at any depth, or when it or a folder in it cannot be read. Empty folders, the files `.DS_Store`, `._*`, `.localized`, `Thumbs.db`, `desktop.ini` and `.directory`, and the folders `.Spotlight-V100`, `.Trashes`, `.fseventsd`, `.TemporaryItems` and `.AppleDouble` are not work.

**Decisions**: D852, D1047

#### Scenario: Empty folders and a .DS_Store are not work
- **GIVEN** a terminal, no recorded root, and a `worktrees/` folder that holds only the empty host, owner and repository folders of removed worktrees and a `.DS_Store`
- **WHEN** `calmer init` runs
- **THEN** it asks where Calmer keeps its working copies, and does not say that working copies already live there

#### Scenario: A file deep in the folder is work
- **GIVEN** a `worktrees/` folder whose only file is `github.com/acme/widgets/fix-1/.git`
- **WHEN** `calmer init` runs in a terminal
- **THEN** it asks nothing and keeps the folder

#### Scenario: A folder that cannot be read is work
- **GIVEN** a `worktrees/` folder with a folder in it that init cannot list
- **WHEN** `calmer init` runs in a terminal
- **THEN** it asks nothing and keeps the folder

### Requirement: Init refuses a working-copies folder that overlaps the Calmer home

`calmer init` SHALL refuse an answer that is the Calmer home, lies inside it or holds it, write no root and say that the folder for working copies must not overlap the Calmer home.

**Decisions**: D852, D895

#### Scenario: An answer that overlaps the home is refused
- **GIVEN** a terminal and a Calmer home at `/Users/dev/.calmer`
- **WHEN** the user types `/Users/dev/.calmer/work` at the question
- **THEN** init refuses the folder, writes no root and says that the folder for working copies must not overlap the Calmer home
