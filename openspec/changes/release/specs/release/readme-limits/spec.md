## Purpose

The README of v2.0.0 states the limits of the locks and where the guarantees end, and the release does not ship until the docs guard finds each stated limit in it.

## ADDED Requirements

### Requirement: The README names the barriers

The README's stated limits SHALL open with what the locks are and name the agent token and the rulesets as the barrier (case C208). They SHALL state what the rulesets hold against an agent that gets past the hooks (a pull request on `main`, no force-push, no deletion, no moved tag, checks on this machine) and that a pull request rule does not stop an agent whose token may merge.

**Decisions**: D463

#### Scenario: A limit is missing
- **GIVEN** a README that does not name the rulesets as the barrier
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names where the guarantees end

The README SHALL state where the no-admin-login guarantee ends: the check covers the agent's `gh` settings folder (`GH_CONFIG_DIR`) and the environment, and the default `gh` folder and the keychain are only warned about, so an agent that leaves `GH_CONFIG_DIR` reaches the owner's login there. It SHALL state that the owner-merge list is protected only by `npm run merge` and the hook on this machine and not on the server.

**Decisions**: D284, D730, D746

#### Scenario: A limit is missing
- **GIVEN** a README with no word on `~/.netrc`
- **WHEN** the docs guard runs
- **THEN** it fails

#### Scenario: The unchecked places are named
- **GIVEN** a README that does not say that another settings folder, `~/.netrc`, `~/.git-credentials` and a project `.env` are not checked
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names how a program hides a command

The README's stated limits SHALL name the other ways that a program runs a command that the text of a call does not show, the commands that switch Calmer's checks off, `calmer init` on a machine not yet set up run by a detached program, and the switch file in the folder that the sentinel names.

**Decisions**: D499

#### Scenario: A limit is missing
- **GIVEN** a README that omits the switch file
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names the paths and texts that the hook does not see

The limits SHALL name a path that an interpreter one-liner or a script builds from pieces, a program named like a reader earlier on PATH, a test file or package script that writes a protected path, and a text that comes from a file, whose question shows the command and not the text.

**Decisions**: D499

#### Scenario: A limit is missing
- **GIVEN** a README that omits the program named like a reader
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names opaque git values and startup files

The limits SHALL name the commands that git runs because of a leading word or an option (`GIT_EDITOR=…`, `git rebase -x`, a value such as `core.sshCommand`), which are opaque values; a file that a startup file sources; and a path that reaches a program other than as a word of the call (computed inside a program, read from a file or an archive member, or received on standard input).

**Decisions**: D499

#### Scenario: A limit is missing
- **GIVEN** a README that omits `git rebase -x`
- **WHEN** the docs guard runs
- **THEN** it fails

### Requirement: The README names the limits of review bots, parallel hooks and Codex output

The README's stated limits SHALL name the parallel result hook, the race with a background job or a second session, a review bot that acts on comments or reviews only the new commits, free text outside a review round and the unmasked Codex output (shell, patch and MCP).

**Decisions**: D347, D463

#### Scenario: A limit is missing
- **GIVEN** a README that omits the unmasked Codex output
- **WHEN** the docs guard runs
- **THEN** it fails

