## Purpose

Init activates a repository and records what the machine needs, and the session start context tells the agent what is in force: Calmer stays silent where nobody set it up, and where it is set up the context is short, shows the five lock answers and names every switch that is open.

## ADDED Requirements

### Requirement: A repository is activated by init and is silent until then

A repository SHALL be activated by `calmer init` at the repo layer, an empty selection being enough; until then Calmer SHALL be silent there, with no context and no side effects, and `doctor` SHALL say "not set up here"; only the merge, push-to-main and pull request locks that the user wrote in the global layer SHALL apply, and built-in defaults and the org layer SHALL never reach it.

**Decisions**: D134, D208, D233

#### Scenario: Installing changes nothing

- **GIVEN** Calmer is installed with no global file
- **WHEN** an agent runs `gh pr merge` in a repository with no `init`
- **THEN** it is allowed silently and no context is injected

#### Scenario: A global lock reaches the unset repository

- **GIVEN** a global `permissions.merge` entry written by the user
- **WHEN** a merge is attempted in a repository with no `init`
- **THEN** the hook enforces that entry

### Requirement: Declining Calmer in an activated repository is an authority change

`calmer init --decline` SHALL write `active: false`; in an activated repository it lowers every repo lock, so it SHALL write a preview whose `touches[]` holds `{type: config, ref: active}` and no settings file, and `--apply <id>` SHALL ask with the native confirmation (Codex: the user runs it in a terminal); activating a repository SHALL need no preview.

**Decisions**: D208, D249

#### Scenario: Decline in an activated repository

- **GIVEN** an activated repository
- **WHEN** `calmer init --decline` runs
- **THEN** it prints a preview, writes no file and exits 4

#### Scenario: Decline where Calmer is not set up

- **GIVEN** a repository with no `init`
- **WHEN** `calmer init --decline` runs
- **THEN** it writes `active: false` and the not-set-up rule stays the same

### Requirement: The defaults place shows the global lock note once

The "your defaults" place SHALL show note G1 once, right before the card question Q5.0, "Your merge and push-to-main locks also apply in repos where Calmer is not set up", with the pull request lock and the reading of `scoped` as `ask`, and the sentence that names which locks still apply after Calmer is switched off in a repository; the organization and project places SHALL NOT show it, and no separate organization hint exists because no approved text for one exists.

**Decisions**: D208, D265, D811

#### Scenario: First visit to your defaults

- **GIVEN** the user edits the global layer
- **WHEN** the questions are emitted
- **THEN** note G1 is shown once

#### Scenario: The organization and project places

- **GIVEN** the user edits the organization layer or the project layer
- **WHEN** the permissions questions are emitted
- **THEN** note G1 is not shown

### Requirement: The session start context is bounded and lists what is in force

The SessionStart context SHALL stay within 8,000 characters, counting the lines that the launcher adds after the lock sentence, and hold the effective settings, the tracker hint, the line of an active switch with its end time, at most 2 splitting lines and one line naming the card in force; there SHALL be no static OMP rule file, and the skill text SHALL never mention `xd://` or client-only tool names.

**Decisions**: D077, D097, D750

#### Scenario: Every line present at once

- **GIVEN** a switch is open, a tracker hint is set and two splitting lines apply
- **WHEN** the context is built
- **THEN** it is at most 8,000 characters

#### Scenario: A notice after a full context

- **GIVEN** the lines before the lock sentence fill the cap, and the launcher adds a request to run `calmer probe` and a drift notice after the lock sentence
- **WHEN** the context is built
- **THEN** it is at most 8,000 characters, both added lines are whole, the header and the lock sentence stay, and the lines before the lock sentence end with the cut note

#### Scenario: An added line that cannot fit

- **GIVEN** an added line is longer than the room that is left beside the header, the cut note and the lock sentence
- **WHEN** the context is built
- **THEN** that line and the lines after it are left out and the context counts as cut

#### Scenario: A repository that is not set up

- **GIVEN** a repository with no `init`
- **WHEN** a session starts
- **THEN** the context is empty

### Requirement: A default install shows no switch line

The session banner SHALL show a line for an open locks switch or secrets switch with its end time, and SHALL show no switch line on a default install; the switches themselves SHALL be written only by `calmer config guard off` and `calmer secrets off` in a terminal.

**Decisions**: D547

#### Scenario: A switch is open

- **GIVEN** the switch file in the state folder holds a locks switch that ends in 40 minutes
- **WHEN** the banner is built
- **THEN** it carries one line with the switch and its end time

#### Scenario: A default install

- **GIVEN** no switch is open
- **WHEN** the banner is built
- **THEN** it carries no switch line

### Requirement: The banner names launch-environment variables that weaken checks

The banner and `doctor` SHALL name, while they are set in the launch environment, the known hook switches listed in the hook-switches data file of the guard assets and the deny-list variables of Global options of `git`, naming `XDG_CONFIG_HOME` whenever it is set, and SHALL name a client home variable (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `PI_CODING_AGENT_DIR`) that points to a folder other than the default.

**Decisions**: D509, D511, D515

#### Scenario: A hook switch is set

- **GIVEN** `HUSKY` is set in the launch environment
- **WHEN** the banner is built
- **THEN** it names `HUSKY` and says where to look

#### Scenario: A default launch environment

- **GIVEN** none of these variables is set
- **WHEN** the banner is built
- **THEN** it carries none of these lines

### Requirement: A client newer than the tested one shows one banner line

A client newer than `testedUpTo` SHALL show one banner line, "locks untested on <client> <version>", and SHALL NOT make the session fail; red is only for a failed canary or a version below the minimum.

**Decisions**: D437

#### Scenario: A newer client

- **GIVEN** a client version above `testedUpTo`
- **WHEN** the banner is built
- **THEN** it carries the line "locks untested on <client> <version>"

### Requirement: Registry values shown in the context are filtered

A registry row flagged `sessionContext` SHALL show its value in the context only as the filtered value, up to 200 characters.

**Decisions**: D458

#### Scenario: A long free-text value

- **GIVEN** a flagged key whose value is 500 characters long
- **WHEN** the context is built
- **THEN** the shown value is filtered and at most 200 characters

### Requirement: Init chooses the home and writes the sentinel from a terminal

`calmer init` run in a terminal SHALL be the only writer of the sentinel `~/.calmer.configured`, one line holding the `realpath` of the home, written before any settings; a terminal `init` SHALL honour `CALMER_HOME` only for a folder that is empty or missing, refuse a folder that holds a config.json it did not write, ask y/N before it uses a home other than `~/.calmer`, and migrate a `configured 2` sentinel to `~/.calmer` only.

**Decisions**: D547, D553, D738, D742, D940, D941

#### Scenario: A planted home with settings

- **GIVEN** `CALMER_HOME` names a folder that holds a config.json that init did not write
- **WHEN** `calmer init` runs in a terminal
- **THEN** it refuses, writes no sentinel and exits 4

#### Scenario: A non-default home

- **GIVEN** `CALMER_HOME` names an empty folder other than `~/.calmer`
- **WHEN** `calmer init` runs in a terminal
- **THEN** it prints the home and asks y/N before writing the sentinel

#### Scenario: A client runs init

- **GIVEN** `calmer init` runs under a client with no terminal
- **WHEN** it would write the sentinel
- **THEN** it refuses

#### Scenario: Another init wrote the sentinel first

- **GIVEN** the sentinel does not exist when `calmer init` starts, and another `calmer init` writes it while this one waits at the y/N question
- **WHEN** this `init` tries to create the sentinel
- **THEN** it keeps the other sentinel, writes no setting, says that another init chose the home and exits 4

### Requirement: The first init after the settings vanished ends the vanished state

The vanished state SHALL end when the settings exist again, which is the first `init`; until then `config set` with no sentinel SHALL refuse and `doctor` SHALL only report the state.

**Decisions**: D578, D738

#### Scenario: A sentinel with no settings

- **GIVEN** a sentinel that names a folder with no settings
- **WHEN** `doctor` runs
- **THEN** it reports the vanished state and writes nothing

### Requirement: Init and doctor record the ps program from a terminal

`init` and `doctor` run in a terminal SHALL write the `ps` entry of `state/tool-paths`: the first record SHALL take the first executable of `/bin/ps` and `/usr/bin/ps` and the `ps` of the hardened PATH only when neither exists, with a yellow `doctor` line; a machine with no `ps` SHALL get a red `doctor` line and an install line from `init`.

**Decisions**: D536, D543, D550, D736

#### Scenario: A stub ps in the user's bin folder

- **GIVEN** `~/bin/ps` is a stub and `/bin/ps` exists
- **WHEN** init records `ps`
- **THEN** the entry is `/bin/ps`

#### Scenario: No ps at all

- **GIVEN** none of the three `ps` programs exists
- **WHEN** `init` runs
- **THEN** it prints an install line instead of the usual one

### Requirement: Init ends with one recommendation of an agent token

At its end `init` SHALL print one line, never a question, that recommends a separate fine-grained token for the agent with no merge, admin or default-branch write (naming the merge right when the `scoped` merge card is chosen), and `doctor` SHALL show the class of the token that `gh` uses; the recommendation SHALL NOT be required and no step SHALL wait for it.

**Decisions**: D463

#### Scenario: The scoped merge card

- **GIVEN** the user chose a card with a `scoped` merge answer
- **WHEN** init ends
- **THEN** the line names the merge right of the token

#### Scenario: The user ignores it

- **GIVEN** the user takes no action on the recommendation
- **WHEN** init is run again
- **THEN** it still finishes and activates the repository

### Requirement: Init: an account with no entry in the account database stops the run

`calmer init` SHALL, for an account with no entry in the account database, print the install line of the doctor copy item, write nothing and exit 4 (needs the user), and SHALL NOT end in a stack trace.

**Decisions**: D941, D1346

#### Scenario: No entry in the account database

- **GIVEN** an account with no entry in the account database
- **WHEN** `calmer init` runs
- **THEN** it prints the install line, writes nothing, exits 4 and shows no system error text

### Requirement: Init: a terminal run writes the git config record

`calmer init` SHALL write the `git-config-files` record when it runs in a terminal that no agent started and git names at least one config file. A run that an agent started SHALL write no record.

**Decisions**: D1345

#### Scenario: Init in a terminal writes the record

- **GIVEN** no `git-config-files` record
- **WHEN** `calmer init` runs in a terminal
- **THEN** the record exists, and a run outside a terminal leaves it missing
