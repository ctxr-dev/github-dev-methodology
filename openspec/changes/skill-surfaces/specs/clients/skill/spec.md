## Purpose

The main skill is the one place where Calmer tells an agent its rules: when to ask, which commands to run, what never to do and what to say when a hook denies a call; this capability defines what the skill holds and what it must never contain.

## ADDED Requirements

### Requirement: One main skill holds the rules and links to references

One main skill `calmer` SHALL hold the rules, when to ask, the quick reference and links to its references; thin command skills SHALL exist only where a client has no slash commands.

**Decisions**: D097

#### Scenario: Claude Code installs

- **GIVEN** the plugin is installed on Claude Code
- **WHEN** its skills are listed
- **THEN** one skill `calmer` exists and no command skill

### Requirement: The skill never names harness-only tools

The skill text SHALL never mention `xd://` or client-only tool names, so that the same text is valid on every client.

**Decisions**: D077

#### Scenario: A client-only tool name in the skill

- **GIVEN** a skill text that names a tool that only one client has
- **WHEN** the skill lint runs
- **THEN** it fails

### Requirement: The skill states how to ask questions

The skill SHALL tell the agent to ask with the client's native question tool and then call `calmer init` with flags; subagents cannot ask on any client, so questions SHALL go through the main thread; the tools limit options (Claude 2 to 4 with a 12-character header, Codex 2 to 3 and only in Plan mode, OMP none), so long questions SHALL use a first page and "More choices", and without a tool the same text is a numbered list.

**Decisions**: D074, D127, D164

#### Scenario: A subagent needs an answer

- **GIVEN** a subagent that needs a user choice
- **WHEN** it follows the skill
- **THEN** it returns the question to the main thread

### Requirement: The skill carries the always-rules

The skill SHALL tell the agent never to approve or dismiss a review, never to force-push or use `--no-verify`, never to push an empty commit to restart checks, never to edit or delete a posted comment, and never to resolve a person's thread unless Q5.8 allows it; a direct resolve always asks, and `calmer pr round` is the smooth path.

**Decisions**: D236, D237, D241

#### Scenario: The agent is about to dismiss a review

- **GIVEN** the skill is loaded
- **WHEN** a task would need a review dismissed
- **THEN** the agent does not run it and reports that the rule forbids it

### Requirement: The agent reports a hook denial and hands the command to the user

When a hook denies one of the always-rules, the agent SHALL say so, give the user the command from its own call to run in a terminal, because the reason carries none, and try nothing else.

**Decisions**: D241

#### Scenario: A force-push is denied

- **GIVEN** the hook denied a force-push
- **WHEN** the agent answers
- **THEN** it says the hook denied it, shows the command to run in a terminal and tries no other route

### Requirement: The agent answers one denial itself

For a push that is too large to check, the agent SHALL run the `calmer secrets scan <id>` that the reason names and push again; it SHALL never run `calmer config guard off` or `calmer secrets off`, which refuse under a client, and when the user asks for either it SHALL give the command for the user's own terminal.

**Decisions**: D547

#### Scenario: A push too large to check

- **GIVEN** a push denied with the id of a scan record
- **WHEN** the agent follows the skill
- **THEN** it runs `calmer secrets scan <id>` and pushes again

#### Scenario: The user asks to switch the locks off

- **GIVEN** the user asks the agent to turn the locks off
- **WHEN** the agent answers
- **THEN** it gives the `calmer config guard off` command for the user's terminal and does not run it

### Requirement: The skill carries the review round loop and the posted-text style

The skill SHALL carry the loop for a review round (`calmer pr round`) and the comment-style rule: every text that Calmer or its agent posts reads like a short note from a person, with plain words, only what is necessary, no capitals for emphasis and no filler, using an installed plain-language skill for these texts when one exists.

**Decisions**: D235

#### Scenario: A reply to a review comment

- **GIVEN** the agent writes a reply
- **WHEN** it follows the skill
- **THEN** the reply is short, plain and without capitals for emphasis

### Requirement: The skill reads and writes only through the safe forms

The skill SHALL read review threads and failing CI logs only through `calmer pr read` and SHALL write commit messages with `-m` or `-F <file>`, and a repository-rule test SHALL enforce both.

**Decisions**: D235

#### Scenario: A skill text that tells the agent to read a thread with `gh`

- **GIVEN** a skill text that names a raw `gh` read for review threads
- **WHEN** the repository-rule test runs
- **THEN** it fails

### Requirement: The skill prints tables and previews verbatim

The skill SHALL tell the agent to print `status`, `worktrees list`, previews and any `doctor` table verbatim and never to summarise them.

**Decisions**: D135

#### Scenario: A doctor table

- **GIVEN** `calmer doctor` printed a table for a warning row
- **WHEN** the agent reports it
- **THEN** the table is shown as printed

### Requirement: The skill says what an exit 3 at once on review_pending means

The skill and the review round reference SHALL say that the watch returns at once with exit 3 and `review_pending` when a gate bot did not answer in time or a configured person was never asked, that the move is `calmer pr request-reviews <pr>` and then the watch again, and that exit 0 for a wait on people holds only when every one of them was asked or has left a comment-only review of the current head.

**Decisions**: D1247, D1288

#### Scenario: A gate bot that timed out

- **GIVEN** a watch that returned at once with exit 3 and `review_pending` and no `(waiting ...)`
- **WHEN** the agent follows the skill
- **THEN** it runs `calmer pr request-reviews <pr>` and calls the watch again

### Requirement: The prose lint reads the short comment flag as a raw read

The prose lint SHALL name `gh pr view` with the short comment flag `-c`, alone or in a cluster of short flags, as a raw read of review text, as it does the long flag `--comments`. Other short flags of `gh pr view` stay safe reads.

**Decisions**: D1289

#### Scenario: The short flag in a skill line

- **GIVEN** a skill line that says to run `gh pr view 5 -c`
- **WHEN** the prose lint runs
- **THEN** it names the line as a raw read
