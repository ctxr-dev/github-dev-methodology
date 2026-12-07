## Purpose

Automation cards let a user pick how much agents do on their own with one question, instead of five: a card only pre-fills the five lock keys at the layer being edited, never touches a lock, and is named for display only.

## ADDED Requirements

### Requirement: Q5.0 offers three cards and Your own mix

Q5.0, the first question of category 5, SHALL offer the cards Careful team, Balanced and Solo autopilot and the option "Your own mix"; its first option, "Use Calmer's default: Careful team", SHALL write nothing and inherit the layer above, and the built-in default SHALL be the same five `ask` values.

**Decisions**: D026, D158, D231

#### Scenario: The first option writes nothing

- **GIVEN** the user picks "Use Calmer's default: Careful team"
- **WHEN** the answer is applied
- **THEN** no `permissions.*` key is written at this layer

#### Scenario: Your own mix

- **GIVEN** the user picks "Your own mix"
- **WHEN** the answer is applied
- **THEN** Q5.1 to Q5.4 and Q5.7 are asked one by one

### Requirement: A card pre-fills exactly the five lock keys

Careful team SHALL write `ask` for `permissions.commit`, `.push`, `.pr`, `.merge` and `.auto_merge`; Balanced SHALL write `scoped` for `commit` and `push` and `ask` for the other three; Solo autopilot SHALL write `scoped` for all five; each authority answer SHALL be `ask`, `scoped` or `never`, with no "always allow", and a key added in a later version SHALL start at `ask` under every card.

**Decisions**: D026, D231

#### Scenario: Balanced

- **GIVEN** the user picks Balanced
- **WHEN** the card is applied
- **THEN** exactly five keys are written: commit and push `scoped`, pr, merge and auto_merge `ask`

#### Scenario: A card writes nothing else

- **GIVEN** the user picks Solo autopilot
- **WHEN** the card is applied
- **THEN** no other key is written and no new key family exists

### Requirement: A card never changes reviews, locks or fixed rows

A card SHALL never turn reviews on, set a reviewer mode or let an AI approval count, and SHALL never touch a lock or a fixed-ask row; contexts SHALL be layers, so an organization can choose Careful team while your defaults choose Solo autopilot and the narrower place wins, and note G2 SHALL appear once at the project place when the effective answer is not Careful team.

**Decisions**: D230, D232, D236

#### Scenario: A card and a fixed row

- **GIVEN** Solo autopilot is the effective card
- **WHEN** a fixed-ask action is attempted
- **THEN** it still asks

#### Scenario: Layers decide the card

- **GIVEN** the organization layer chose Careful team and your defaults chose Solo autopilot
- **WHEN** the effective answers are resolved in a project of that organization
- **THEN** the narrower place wins

#### Scenario: Note G2 at the project place

- **GIVEN** the effective card is Solo autopilot
- **WHEN** the permissions questions are emitted for the project place
- **THEN** note G2 is shown once, right before the card question, and it is not shown while the effective card is Careful team or at another place

### Requirement: postureOf names a card for display only

`postureOf(effective)` in the init module SHALL name a card only for the three exact answer sets and otherwise name none; it SHALL feed only the init menu row, one SessionStart line and `doctor`, and `status` SHALL show no card name; no "posture" key SHALL exist, and an import-rule test SHALL fail if anything under the authority module imports it.

**Decisions**: D231, D232

#### Scenario: A custom mix

- **GIVEN** an answer set that equals none of the three cards
- **WHEN** `postureOf` runs
- **THEN** it names no card

#### Scenario: The authority module imports it

- **GIVEN** a file under the authority module that imports `postureOf`
- **WHEN** the import-rule test runs
- **THEN** it fails

### Requirement: The session line and doctor always list the five answers

The SessionStart line and `doctor` SHALL always list the resolved answer of the five lock keys after the card name, whatever the answers are, and SHALL write every answer that is not `ask` or `never` in capitals, so that settings that open a lock are never silent, whoever wrote them.

**Decisions**: D231, D232, D946

#### Scenario: A default install

- **GIVEN** no override
- **WHEN** the line is built
- **THEN** it names Careful team and lists five `ask` answers

#### Scenario: A detached init wrote scoped answers

- **GIVEN** settings with `scoped` for merge
- **WHEN** the line is built
- **THEN** the merge answer appears in capitals

#### Scenario: Doctor in a repository that is not set up

- **GIVEN** a repository that is not set up, a global `permissions.merge` of `scoped` and an organization `permissions.pr` of `never`
- **WHEN** `doctor` builds the line
- **THEN** it lists merge as `ask`, lists no pull-request lock, and says that the lock comes from the global layer

### Requirement: Doctor lists only what the hooks enforce in a repository that is not set up

In a repository that is not set up, `doctor` SHALL list instead what the hooks enforce there, which is only the global entries of the merge, auto-merge, push and pull-request locks with `scoped` read as `ask`, and SHALL say that no lock reaches the repository when the global file holds none. The organization layer and the built-in defaults never reach it, and the commit lock is not enforced there.

**Decisions**: D231, D232, D946

#### Scenario: No global file

- **GIVEN** a repository that is not set up and no global file
- **WHEN** `doctor` builds the line
- **THEN** it says that no lock reaches the repository

### Requirement: Writing a card is an authority change

Writing a card SHALL print a preview that names the five keys and apply only with `--apply <preview-id>` after the native confirmation (on Codex the user runs the command in a terminal), so that an agent can never raise the level itself; re-running `calmer init` SHALL show every answer again, so a card's five keys can be changed later one by one.

**Decisions**: D231, D232

#### Scenario: The agent applies a card

- **GIVEN** an `init --answers` call that holds a card
- **WHEN** it runs without `--apply`
- **THEN** it prints a preview that names the five keys and exits 4

### Requirement: Scoped counts as ask where Calmer is not set up

In a repository that is not set up, a `scoped` answer SHALL count as `ask`, so a card never grants autonomy where nobody opted in; `permissions.pr` SHALL apply there only if the user set it in the global layer, and a direct thread resolve SHALL follow the pull request row's repository rules.

**Decisions**: D229, D233, D576

#### Scenario: Solo autopilot in an unset repository

- **GIVEN** a global `permissions.merge` of `scoped` and a repository with no `init`
- **WHEN** a merge is attempted
- **THEN** it is treated as `ask`

### Requirement: permissions.pr covers every pull request step

`permissions.pr` SHALL cover opening and readying a pull request, reviewer requests and re-requests, thread replies, resolving threads and CI re-runs (once per head; a re-run counts as a round only if red again); auto-fix rounds SHALL follow commit and push within the caps of 2 CI and 3 review; a pull request step SHALL have its own question and SHALL NOT be mapped to the push answer.

**Decisions**: D220, D234

#### Scenario: Pull request open under Careful team

- **GIVEN** `permissions.pr` is `ask`
- **WHEN** the agent opens a pull request
- **THEN** it asks first

#### Scenario: A CI re-run

- **GIVEN** a failed check on a head
- **WHEN** the check is re-run once
- **THEN** it does not count as a round unless it fails again

### Requirement: Resolving a person's thread is its own choice and is not part of a card

Q5.8, `permissions.resolve_person_threads`, SHALL default to resolving only bot threads, be allowed on every layer and be kept out of the cards; it SHALL govern `calmer pr round` only, because a direct resolve always asks.

**Decisions**: D237, D576

#### Scenario: A card is chosen

- **GIVEN** the user picks Solo autopilot
- **WHEN** the card is applied
- **THEN** `permissions.resolve_person_threads` is not written
