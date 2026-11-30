## Purpose

The client adapters of Calmer for Claude Code, Codex and OMP: the facts that core reads about a client, how a hook decision reaches each client, the version floors, and the OMP extension with its two-stage handler, so that every locked action is enforced by the client's own hook and never by prose.

## ADDED Requirements

### Requirement: Adapters: core reads client facts only through the ClientAdapter

Each of Claude, Codex and OMP SHALL have one adapter that implements `ClientAdapter{id, detect(env, payload), version(), floors, questionLimits, sessionStartShape, denyForm}` and states its result and failed-call events, whether each can replace the text, `askTextMax`, `askLinesMax` and `testedUpTo`. Core, `hook-wiring.mjs` and `doctor` SHALL read client facts only through it.

**Decisions**: D222

#### Scenario: A fake client drives core
- **GIVEN** a `FakeClient` that implements the port
- **WHEN** a core test asks for the floors and the deny form
- **THEN** it gets them through the adapter and reads no client file

### Requirement: Adapters: the deny form is frozen from the signed exit table

Each adapter's `denyForm` SHALL equal its row of the wave-0 exit table that the owner signed, and a repo-rule test SHALL fail when it differs. The table lists the deny form, whether a result can be masked, what `ask` does without a UI, the measured p95 values and the input-size limit; `release` regenerates it and fails on a difference against the adapters.

**Decisions**: D342, D433, D665

#### Scenario: A drifted adapter fails
- **GIVEN** an adapter whose `denyForm` differs from the signed table
- **WHEN** the repo-rule test runs
- **THEN** it fails and names the client

### Requirement: Adapters: a client with no deny form is not enforced

A client that honours neither the JSON deny nor the exit 2 form (`denyForm` `none`) SHALL have its locks reported as "not enforced"; `doctor` is red for it and the release waits for it, as for Codex.

**Decisions**: D327, D650

#### Scenario: A client with `none` is red
- **GIVEN** an adapter whose `denyForm` is `none`
- **WHEN** `doctor` runs
- **THEN** it prints "locks not enforced" for that client in red

### Requirement: Adapters: version floors degrade authority and never raise it

The floors are Claude at least 2.1.145 (recommended at least 2.1.300; below 2.1.295 a hook error lets the command through), Codex at least 0.148 (0.134 degrades) and OMP at least 18.14.1. Each floor SHALL be a `--version` contract row with a `lock` field, so that `cap(client)` has one source; until an old client is upgraded every `scoped` authority there degrades to `ask`.

**Decisions**: D071, D138

#### Scenario: An old Claude degrades scoped
- **GIVEN** Claude 2.1.290 and `scoped` authority
- **WHEN** a merge is judged
- **THEN** the answer is `ask`

### Requirement: Hook decisions: a locked action is enforced by the client's hook

When an action's authority is `ask` or `never` the client hook SHALL enforce it; a prose rule is never the only enforcement. `ask` maps to Claude `permissionDecision: "ask"`, to OMP `ctx.ui.confirm` when `ctx.hasUI` and to a deny otherwise, and on Codex to a deny whose reason tells the user to run the command in a terminal. `never` is a deny everywhere.

**Decisions**: D069, D084, D136, D137

#### Scenario: Codex cannot ask
- **GIVEN** an action whose authority is `ask`
- **WHEN** Codex judges it
- **THEN** the hook denies it with the terminal instruction

### Requirement: Hook decisions: ask never answers itself

Where the hook payload carries the permission mode of the session, `ask` SHALL be turned per call into a deny with the terminal instruction when that mode answers an ask by itself (`bypassPermissions` or `acceptEdits` on Claude, an approval policy of `never` on Codex). Where a client auto-approves or cannot answer, `ask` maps to `deny` on that client and `doctor` says so.

**Decisions**: D196, D521

#### Scenario: A bypass session gets a deny
- **GIVEN** a Claude payload in mode `bypassPermissions`
- **WHEN** a locked action would ask
- **THEN** the hook denies it with the terminal instruction

### Requirement: OMP: one extension judges every tool

OMP SHALL have one extension that handles `session_start`, `tool_call`, `tool_result` and `input`. Its `tool_call` handler SHALL judge every tool name except the three read tools that `clients.json` lists, so that a tool that OMP or an MCP server adds is judged from its first day, and SHALL extract command strings from `eval` and `github` calls. It fails closed: a thrown error blocks the call.

**Decisions**: D069, D196, D451

#### Scenario: A new tool is judged
- **GIVEN** an MCP tool that OMP did not know when the extension shipped
- **WHEN** the tool is called
- **THEN** the extension judges it

### Requirement: OMP: stage 1 guards before the data loads

The extension SHALL register its `tool_call` handler first as stage 1, which judges shell tools against the fallback list that `hook-wiring.mjs` compiles into `stage1.generated.mjs`, imported statically so that it needs no file read. Until the main extension reports that it is registered, stage 1 SHALL deny every call that the list matches, so that OMP never starts with no guard.

**Decisions**: D312, D334, D451, D645

#### Scenario: An unparsable extension leaves a forced push denied
- **GIVEN** a main extension that fails to parse
- **WHEN** `git push --force` and `ls` are called
- **THEN** stage 1 denies the push and allows `ls`

### Requirement: OMP: stage 2 loads in its own try

After stage 1 the extension SHALL load the pattern data, the shards and the operations in its own `try`. If the load fails, a call that stage 1 flagged is blocked with the broken-hook reason and every other call passes. The extension reads everything at start and later nothing, so deleting or replacing the plugin directory while OMP runs cannot make a later read throw.

**Decisions**: D312, D318, D645

#### Scenario: A deleted plugin directory changes nothing
- **GIVEN** an extension that has loaded
- **WHEN** the plugin directory is deleted and a call is made
- **THEN** the extension still judges the call from memory

### Requirement: Codex: hooks fail open and the rules file is the second lock

Codex fails open on a hook error, so Calmer SHALL treat `calmer.rules` as the second lock there. A Codex hook deny holds only after the owner has trusted the plugin hooks in `/hooks`, again after every plugin update, and Codex locks are best effort until the canary is green on the machine.

**Decisions**: D069, D201, D218, D242

#### Scenario: A silent Codex hook blocks the release
- **GIVEN** a Codex hook that never fires
- **WHEN** the release gate runs
- **THEN** the release stays blocked and the owner gets options
