## Purpose

The vanished-settings rule covers the state in which Calmer was configured and its settings are gone. The sentinel names the Calmer home. When the home holds no settings, the user's answers, a lock set to never included, are unknown, so a habitual yes must not answer for them. The rule decides what the hook does in that state, how the state ends and who may write the sentinel.

## ADDED Requirements

### Requirement: Only a terminal init writes the sentinel
Only `calmer init`, run in a terminal, SHALL write the sentinel `~/.calmer.configured`, always at that path in the user's folder: one line, the `realpath` of the Calmer home, no generation marker, no secret, itself a protected path. No hook, no other command (`config set` and `doctor` included) and no tool call of an agent SHALL write it.

**Decisions**: D547, D552, D738

#### Scenario: init under a client ancestor writes nothing
- **GIVEN** a client binary as a process ancestor and no sentinel
- **WHEN** `calmer init` runs
- **THEN** it writes nothing, not even its other files, and prints the fixed line of copy item 77

#### Scenario: Settings never exist without the sentinel
- **GIVEN** no sentinel and a home that holds settings
- **WHEN** `calmer config set` and `calmer doctor` run
- **THEN** `config set` refuses with the line of copy item 77, `doctor` is red with it, and neither writes a sentinel

### Requirement: The home is found through the account database and nowhere else
Every hook, the launcher and the CLI SHALL find the sentinel in the home folder that the account database gives (`os.userInfo().homedir` in node, the `~<user>` expansion of the shell in the launcher), never through `$HOME`, and SHALL take the Calmer home from the sentinel and from nothing else. A `HOME=` word, an exported `HOME` and a client that another client started with another `HOME` SHALL move none of them.

**Decisions**: D555, D742, D547

#### Scenario: A planted sentinel is not read
- **GIVEN** `HOME=/tmp/h` and a planted sentinel below `/tmp/h`
- **WHEN** the CLI and the hook look for the sentinel
- **THEN** both read the real one, and a lookup that throws sends the call down the node-stage failure path

#### Scenario: Price of the account-database rule
- **GIVEN** a user whose account home is the folder that the account database gives
- **WHEN** the hook looks for the sentinel
- **THEN** it finds it there, and the rule costs nothing, because a user's home is the account's home

### Requirement: CALMER_HOME is read by a terminal init alone
`CALMER_HOME` SHALL be read by `calmer init` alone, in a terminal, to pick the home before the sentinel exists (default `~/.calmer`), and only for a folder that does not exist or is empty. Hooks, the launcher and every other CLI command SHALL ignore it. A non-default home stays a supported feature, which is why the variable is not dropped.

**Decisions**: D547, D553, D742

#### Scenario: The variable moves nothing outside init
- **GIVEN** `CALMER_HOME=/tmp/h` in the environment of the hook, the launcher or a command other than a terminal `init`
- **WHEN** they run
- **THEN** the home they read does not change

### Requirement: init asks before it adopts a home other than the default
`init` SHALL refuse a `CALMER_HOME` folder that already holds a `config.json` that this `init` did not write, print the line of copy item 78, write no sentinel and exit 1. For a home other than `~/.calmer` it SHALL print the home and ask y/N, reading the answer from the terminal itself and treating no terminal as n, before it writes the sentinel.

**Decisions**: D553, D742

#### Scenario: A planted home is shown to the user and not adopted silently
- **GIVEN** `CALMER_HOME=/tmp/h` with `/tmp/h` empty or missing, and in another run a `/tmp/h` that holds a foreign `config.json`
- **WHEN** `calmer init` runs in a plain terminal
- **THEN** after `y` the first writes the sentinel with the `realpath`, after `n`, any other answer or no terminal it writes nothing, and the second refuses with exit 1

### Requirement: A lost sentinel of a non-default home is accepted by design
A lost sentinel of a home that is not `~/.calmer` and holds settings SHALL be accepted by design, not repaired by a program. Copy item 78 SHALL name the recovery, which the user does in a terminal: move the folder aside, run `init`, copy `config.json` back. The price is one manual step on a rare loss.

**Decisions**: D559

#### Scenario: The recovery is the user's
- **GIVEN** a non-default home that holds settings and no sentinel
- **WHEN** `doctor` runs
- **THEN** it reports the loss and the recovery of copy item 78 and repairs nothing

### Requirement: Settings are vanished when the sentinel names a home with none
When the sentinel exists and neither the global file nor any repo layer file exists in the home that it names, the settings SHALL be treated as vanished and the user's answers as unknown. A sentinel that is empty, holds a relative path or names a missing folder SHALL count the same. A missing sentinel SHALL mean that Calmer was never configured.

**Decisions**: D214, D738

#### Scenario: Every shape of a sentinel without settings is the state
- **GIVEN** a sentinel that is empty, relative, names a missing folder, or names a folder with no settings
- **WHEN** `gh pr merge 5` is judged
- **THEN** each is judged under the vanished-settings rule

### Requirement: In the vanished state merge-class and pull request calls are denied
A call that matches a merge-class pattern (merge, auto-merge, a push to the default branch, `calmer merge`) or any pull request step, the raw thread resolve included, SHALL be denied on every client with "Calmer's settings vanished: run calmer doctor in a terminal", because a habitual yes must not answer for a lock that the user may have set to `never`.

**Decisions**: D244, D214

#### Scenario: A merge is denied and status passes
- **GIVEN** the sentinel exists and the settings are gone
- **WHEN** `gh pr merge 5` and `git status` are judged
- **THEN** the merge is denied with the vanished-settings reason and `git status` is allowed

### Requirement: In the vanished state other locked calls ask and the rest pass
A call that matches any other locked pattern or a protected path SHALL ask with "Calmer's settings vanished: run calmer doctor" (Codex: deny, with the terminal instruction), and every other call SHALL pass. The state SHALL apply wherever Calmer is configured, in a repo that is not set up as well, because it aims at the machine and not at a repo.

**Decisions**: D214, D244, D208

#### Scenario: A locked push asks and an ordinary call passes
- **GIVEN** the vanished state in a repo that is not set up
- **WHEN** `git push origin feature` and `ls` are judged
- **THEN** the push asks with the fixed reason (Codex: denies) and `ls` passes

### Requirement: The first init or config set in the vanished state is a native ask
`calmer init` and `calmer config set` SHALL be a native ask with "Restoring your settings replaces your earlier answers. Continue?" while the state holds (Codex cannot ask: deny, with the terminal instruction to run the command yourself), because their first write would replace a lost `never` with the built-in `ask`. A yes SHALL let that one write through; it writes the settings again, ends the state and leaves the sentinel as it is.

**Decisions**: D249, D578, D266

#### Scenario: One yes ends the state
- **GIVEN** the vanished state and a Claude session
- **WHEN** the agent runs `calmer config set` and the user answers yes
- **THEN** that write goes through, the settings exist again and the state ends

### Requirement: Nothing unlocks the state by another route
`calmer doctor` SHALL say what is missing and whether it ran in a terminal, as information only, because an agent can fake a terminal (`script`, a pty, `ssh -t`). Merge-class and pull request calls SHALL stay denied until the settings exist again. A reset on purpose is the user's, in a terminal (delete the folder and the sentinel); an agent's reset is the always-deny row, because one habitual yes would remove both.

**Decisions**: D578, D244, D525

#### Scenario: doctor in a faked terminal changes nothing
- **GIVEN** the vanished state and a `doctor` run under `script`
- **WHEN** `gh pr merge 5` is judged afterwards
- **THEN** it is still denied

### Requirement: A missing sentinel is never repaired silently
A missing sentinel SHALL never be repaired by a hook, by an agent or by `doctor`. Every `doctor` run SHALL check that the sentinel exists whenever the default home holds a settings file; when it is missing `doctor` SHALL be red and say that the user runs `calmer init` in a terminal, which writes it again, so that a failed first write cannot make a later deletion silent.

**Decisions**: D738, D214

#### Scenario: A deleted sentinel turns doctor red
- **GIVEN** the default home holds settings and the sentinel was deleted
- **WHEN** `doctor` runs
- **THEN** it is red with the line of copy item 77 and writes no sentinel

### Requirement: Redirecting the home never lowers a lock
The session banner and `doctor` SHALL print a home other than `~/.calmer`. A sentinel that names a folder with no settings is the vanished state, so that a redirected home never lowers a lock, and a preview binds the home that wrote it. The launcher's first step, exit 0 for a machine with no sentinel, SHALL be an optimisation only: a test runs the not-configured cases with and without it and requires identical decisions.

**Decisions**: D553, D547

#### Scenario: A non-default home is shown
- **GIVEN** a sentinel that names a home other than `~/.calmer`
- **WHEN** a session starts and `doctor` runs
- **THEN** both print that home
