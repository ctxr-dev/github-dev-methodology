## Purpose

The GitHub work-items provider validates issues, labels and hierarchy, enforces the acceptance and readiness rules and claims, and treats every word from the forge as untrusted, without writing any file into the user's repository.

## ADDED Requirements

### Requirement: Work items: forge text is printed as untrusted

Everything that Calmer prints from GitHub into agent context SHALL be wrapped as untrusted, and an HTML comment in it that looks like a Calmer marker (a `plan=` marker, a lease or claim marker) SHALL be stripped.

**Decisions**: D136, D458

#### Scenario: A forged marker is stripped

- **GIVEN** an issue comment that holds a `plan=` marker comment
- **WHEN** Calmer prints the issue
- **THEN** the marker is gone and the text is wrapped as untrusted

### Requirement: Work items: Calmer's own lines never quote a title

A line that Calmer writes itself, such as a question, a finding or a problem, SHALL name a GitHub item by its number, link or position and SHALL NOT quote its title or body. A repository test SHALL scan `commands` and `core` for a title or a body interpolated outside the wrapper and SHALL fail on any use that is not in its allow list, where every entry states why the text is not from GitHub or is printed inside the wrapper.

**Decisions**: D744

#### Scenario: A title is not quoted outside the wrapper

- **GIVEN** a source file that interpolates the title of a GitHub item into a printed line
- **WHEN** the repository test scans `commands` and `core`
- **THEN** the test fails and names the file, the line and the expression

### Requirement: Work items: a VERIFY line from a ticket is never run unasked

A `VERIFY:` line of an issue SHALL be flagged "from the ticket: ask before running" and SHALL NOT run without asking, unless the issue's author has write access by the permission read; a failed read counts as untrusted, and a collaborator with permission `read` is flagged.

**Decisions**: D467

#### Scenario: A read-only collaborator is flagged

- **GIVEN** an issue whose author is a collaborator with permission `read`
- **WHEN** its `VERIFY:` lines are printed
- **THEN** each carries the flag "from the ticket: ask before running"

#### Scenario: A failed permission read is untrusted

- **GIVEN** the permission read fails
- **WHEN** the lines are printed
- **THEN** they are flagged

### Requirement: Work items: no issue is read without a GitHub tracker

With the tracker `none` or `other`, including the "GitHub Issues" hint of the default profile, the provider SHALL read and write no issue; a work key is only stored and used in names.

**Decisions**: D169, D209

#### Scenario: The default profile reads no issue

- **GIVEN** the profile "Branches and worktrees only"
- **WHEN** `calmer work #42` runs
- **THEN** no GitHub call is made for the issue

### Requirement: Work items: no workflow or file is written into the user repository

The provider SHALL write no workflow and no other file into the user's repository, and dependency enforcement SHALL live in the CLI and the skill.

**Decisions**: D013

#### Scenario: Validation leaves the tree clean

- **GIVEN** a clean user repository
- **WHEN** `validate issues`, `validate tree` and `validate labels` run
- **THEN** the repository's working tree is still clean

### Requirement: Work items: issue bodies follow the Markdown skeleton

Issue bodies SHALL come from the methodology's Markdown skeleton, and issue forms SHALL be generated into the repository only when the user said yes to the init question, which defaults to no.

**Decisions**: D017

#### Scenario: Forms are off by default

- **GIVEN** an init without an answer to the issue-forms question
- **WHEN** a plan is synced
- **THEN** no issue form is written into the repository

### Requirement: Acceptance: the form follows the init answer

The acceptance form SHALL be the commands, Gherkin or both, as the init answer says; the default SHALL be `combined`, downgraded to `commands` for chores, docs and bugs with a repro.

**Decisions**: D018, D028

#### Scenario: A chore is downgraded

- **GIVEN** the default `combined` form and an issue of kind chore
- **WHEN** it is validated
- **THEN** a list of commands satisfies the rule

### Requirement: Acceptance: the combined form has at most five scenarios and one Unchanged

A `combined` issue SHALL have at most 5 WHEN/THEN scenarios, each with at least one `VERIFY:` command or a limited `manual(...)` line, and exactly one "Unchanged" scenario.

**Decisions**: D027

#### Scenario: Six scenarios fail

- **GIVEN** an issue with six WHEN/THEN scenarios
- **WHEN** it is validated
- **THEN** the rule for at most five scenarios fails with a one-line fix

#### Scenario: No Unchanged scenario fails

- **GIVEN** an issue with no "Unchanged" scenario
- **WHEN** it is validated
- **THEN** the rule for exactly one fails

### Requirement: Acceptance: a bug fix needs a red-on-base check

An issue of kind bug SHALL have a check that is red on the base before the fix.

**Decisions**: D027

#### Scenario: A bug without the check fails

- **GIVEN** a bug issue with no red-on-base check
- **WHEN** it is validated
- **THEN** the validation fails with a one-line fix

### Requirement: Acceptance: the validator never runs issue text

The validator SHALL read the text of an issue and SHALL NOT execute any `VERIFY:` line or other text from it.

**Decisions**: D027

#### Scenario: A hostile command stays unrun

- **GIVEN** an issue whose `VERIFY:` line would create a file
- **WHEN** the issue is validated
- **THEN** the file does not exist

### Requirement: Work items: a tracker that the agent drives gets no Calmer adapter

Calmer SHALL ship no adapter for a tracker tool that the agent drives and SHALL take from it only neutral data: the work key and, optionally, plain Markdown through `--brief-file`; the tracker choice SHALL be `none`, `github` or `other` with an optional free-text hint.

**Decisions**: D183, D184, D187

#### Scenario: A Jira key with a brief

- **GIVEN** tracker `other` with the hint "Jira Cloud via acli"
- **WHEN** the agent runs `calmer work ABC-123 --brief-file <path>`
- **THEN** Calmer stores the key and reads only the brief

### Requirement: Readiness: a ten-point rubric applies per mode

The readiness rubric SHALL have 10 points and pass at 8 or more with 2 hard gates met, applied as the init mode says: strict (enforced for agents), advisory, or dynamic (asked of the user per task right before work starts); each failing point SHALL come with a one-line fix.

**Decisions**: D019

#### Scenario: Strict refuses a low score

- **GIVEN** mode `strict` and an issue that scores 7
- **WHEN** an agent starts the work
- **THEN** the start is refused and each failing point shows its fix

#### Scenario: Advisory warns only

- **GIVEN** mode `advisory` and the same issue
- **WHEN** an agent starts the work
- **THEN** the start goes on with the failing points listed

### Requirement: Readiness: the advisory runs on a brief

With the tracker `other`, the readiness advisory SHALL run on the text of `--brief-file`; every `VERIFY:` line from a brief SHALL be flagged "from the ticket: ask before running", except in the brief of a GitHub issue whose author has write access by the permission read.

**Decisions**: D185, D467

#### Scenario: A brief is scored

- **GIVEN** tracker `other` and a `--brief-file` in plain Markdown
- **WHEN** `calmer work <key> --brief-file <path>` runs
- **THEN** the advisory scores the brief and flags its `VERIFY:` lines

### Requirement: Validate: issues, tree and labels are three commands

`validate issues` SHALL check issue text against the acceptance and readiness rules, `validate tree [--up]` SHALL check the hierarchy against the sizes of the profile, and `validate labels` SHALL check the label set.

**Decisions**: D027, D010

#### Scenario: Each command checks its own subject

- **GIVEN** a repository with one bad issue, one oversized tree and one missing label
- **WHEN** the three commands run
- **THEN** each reports only its own finding

### Requirement: Validate: sizes follow the active profile

`validate tree` SHALL read sizes and depth caps from the active profile: `sizes.children`, `sizes.depthCap` and `sizes.depthCapWithoutInitiative`. A profile with an Initiative level SHALL use `depthCap` and any other profile `depthCapWithoutInitiative`. At 90 children the check SHALL fail and tell the author to link a successor epic with Relates-to; it SHALL NOT write the link. Epic, feature and task durations are author limits and are not measured, as the work-item model holds no duration.

**Decisions**: D009, D010, D011, D043, D768

#### Scenario: Children over the warn size

- **GIVEN** the `flow` profile and an epic with 26 children
- **WHEN** `validate tree` runs
- **THEN** it warns and does not fail

#### Scenario: Children at the fail size

- **GIVEN** an epic with 90 children, closed ones counted
- **WHEN** `validate tree` runs
- **THEN** it fails and tells the author to link a successor epic with Relates-to, and it creates no link

#### Scenario: Depth follows the profile

- **GIVEN** a tree of 4 levels
- **WHEN** `validate tree` runs under `scrum`, and then under `initiative-roadmap`
- **THEN** it fails under `scrum`, which allows 3 levels, and passes under `initiative-roadmap`, which allows 4

### Requirement: Validate: a profile switch checks only new or touched issues

After a profile switch, validation SHALL check only new or touched issues and list the legacy trees; data SHALL move only by an explicit command.

**Decisions**: D047

#### Scenario: Legacy trees are listed

- **GIVEN** a profile switched from `flow` to `scrum`
- **WHEN** `validate issues` runs
- **THEN** untouched issues are not checked and their trees are listed as legacy

### Requirement: Labels: about eleven locked flags plus area labels

The label set SHALL be about 11 locked flags plus extensible `area:*` labels, with the delimiter `:`, kind, priority and size taken from native fields; every label SHALL have a plain-language description.

**Decisions**: D014

#### Scenario: A label without a description fails

- **GIVEN** a locked label with an empty description
- **WHEN** `validate labels` runs
- **THEN** it reports the label

### Requirement: Labels: replaced labels are archived and old issues are not rewritten

A replaced label SHALL be archived through REST, and no old issue SHALL be rewritten.

**Decisions**: D016

#### Scenario: An old issue keeps its text

- **GIVEN** a label that a new set replaces
- **WHEN** the labels are updated
- **THEN** the old label is archived and no issue body changes

### Requirement: Claims: an issue with open blockers cannot be claimed

Claiming an issue that has open blockers SHALL be refused by the CLI; toward humans the rule is advisory only.

**Decisions**: D013

#### Scenario: A blocked claim is refused

- **GIVEN** an issue blocked by an open issue
- **WHEN** an agent claims it
- **THEN** the claim is refused and names the blocker

#### Scenario: The claim reports who holds the issue

- **GIVEN** an issue that already has an assignee
- **WHEN** an agent claims it
- **THEN** the result lists the assignees that the issue had before the claim

#### Scenario: The claim can stop on another holder

- **GIVEN** an issue that another login already holds
- **WHEN** the claim is made with the stop option
- **THEN** it is refused as held, names the holders and writes nothing

### Requirement: Iterations: extended only by explicit command

Iterations SHALL grow only through `iterations extend --count N`, which SHALL show a preview and need the owner's confirmation.

**Decisions**: D045

#### Scenario: No confirmation, no change

- **GIVEN** `iterations extend --count 2`
- **WHEN** the owner does not confirm the preview
- **THEN** no iteration is created

### Requirement: Iterations: a milestone is never required

A milestone SHALL NOT be required; where a milestone stands for a sprint, the iteration support of the profile SHALL cover it.

**Decisions**: D012

#### Scenario: No milestone is needed

- **GIVEN** an issue without a milestone on the `flow` profile
- **WHEN** it is validated
- **THEN** the missing milestone is not a finding

### Requirement: Validate: heading parsing is capped and linear

The validator SHALL read at most 64 KB of an issue body with a linear scan and no nested quantifier, and SHALL fail a longer body with a plain message.

**Decisions**: D452

#### Scenario: Attacker text parses in linear time

- **GIVEN** a 1 MB body of `#` and spaces and a heading line of 100,000 characters
- **WHEN** the validator parses them
- **THEN** the parse time grows no faster than linearly with the length of the text, a time limit is a ceiling and not a cost, and the body over the cap fails with a plain message
