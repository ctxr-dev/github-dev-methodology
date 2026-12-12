## Purpose

The client adapters of Calmer for Claude Code, Codex and OMP: the facts that core reads about a client, how a hook decision reaches each client, the version floors, the OMP extension with its two-stage handler and the limits that no client hook can close, so that a locked action is enforced by the client's own hook and never by prose, and a case that no hook sees is a stated limit.

## ADDED Requirements

### Requirement: Adapters: core reads client facts only through the ClientAdapter

Each of Claude, Codex and OMP SHALL have one adapter that implements `ClientAdapter{id, detect(env, payload), version(), floors, questionLimits, shellKeepsCwd, payloadCwdFollows, sessionStartShape, denyForm}` and states its result and failed-call events, whether each can replace the text, `askTextMax`, `askLinesMax` and `testedUpTo`. Core, hook-wiring.mjs and `doctor` SHALL read client facts only through it.

**Decisions**: D222

#### Scenario: A fake client drives core
- **GIVEN** a `FakeClient` that implements the port
- **WHEN** a core test asks for the floors and the deny form
- **THEN** it gets them through the adapter and reads no client file

### Requirement: Adapters: detect order, the session id and the question limits

`ClientAdapter.detect` SHALL test the OMP markers (`OMPCODE`, `PI_SESSION_ID`) before `CLAUDECODE`, because OMP exports `CLAUDECODE=1`; the Codex session id is the payload `session_id`, not an environment variable. `questionLimits` SHALL be 14 lines and 1099 characters on Claude and 14 lines and 1000 characters on OMP, the decisive sentence last, as OMP clips the top. `shellKeepsCwd` and `payloadCwdFollows` SHALL be false on Codex and OMP and true on Claude, as the wave-0 exit table measured.

**Decisions**: D222, D341

#### Scenario: OMP is not taken for Claude
- **GIVEN** an environment with `OMPCODE` and `CLAUDECODE=1` (wave-0 fixtures tests/fixtures/live/clients/omp-nested.json and tests/fixtures/live/clients/omp-hooks.json)
- **WHEN** `detect` runs
- **THEN** it answers OMP

#### Scenario: The Codex session id comes from the payload
- **GIVEN** a Codex hook payload with a `session_id` and an environment with no session variable (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json)
- **WHEN** the adapter reads the session
- **THEN** it returns the payload `session_id`, and `shellKeepsCwd` and `payloadCwdFollows` read false

### Requirement: Adapters: the deny form is frozen from the signed exit table

Each adapter's `denyForm` SHALL equal its row of the wave-0 exit table that the owner signed, and a repo-rule test SHALL fail when it differs. The table lists the deny form, whether a result can be masked, what `ask` does without a UI, the measured p95 values and the PreToolUse input-size limit; `release` regenerates it and fails on a difference against the adapters.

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

Where the hook payload carries the permission mode, a Claude `ask` under `bypassPermissions` or `acceptEdits` SHALL become a deny with the terminal instruction, though Claude would still ask. Codex (mode always `bypassPermissions` under `exec`) and OMP (no mode field) SHALL NOT read a mode: a Codex `ask` is a deny, and an OMP `ask` is `ctx.ui.confirm` when `ctx.hasUI` and a deny otherwise.

**Decisions**: D196, D521

#### Scenario: A bypass session gets a deny
- **GIVEN** a Claude payload in mode `bypassPermissions`
- **WHEN** a locked action would ask
- **THEN** the hook denies it with the terminal instruction

#### Scenario: Codex exec never reads the mode
- **GIVEN** a Codex payload under `exec` whose mode reads `bypassPermissions` (wave-0 fixture tests/fixtures/live/clients/codex-ask-ui.json)
- **WHEN** a locked action would ask
- **THEN** the hook denies it with the terminal instruction, as it does in every Codex mode

#### Scenario: An OMP ask has no mode to read
- **GIVEN** an OMP call with no mode field and no UI (wave-0 fixture tests/fixtures/live/clients/omp-ask-ui.json)
- **WHEN** a locked action would ask
- **THEN** the extension denies it, and with a UI it calls `ctx.ui.confirm`

### Requirement: OMP: one extension judges every tool

OMP SHALL have one extension that handles `session_start`, `tool_call`, `tool_result` and `input`. Its `tool_call` handler SHALL judge every tool name except the three read tools that clients.json lists, so that a tool that OMP or an MCP server adds is judged from its first day, and SHALL extract command strings from `eval`, `github`, `gitlab` and `debug` calls. It fails closed: a thrown error blocks the call.

**Decisions**: D069, D196, D451

#### Scenario: A new tool is judged
- **GIVEN** an MCP tool that OMP did not know when the extension shipped
- **WHEN** the tool is called
- **THEN** the extension judges it

### Requirement: OMP: an eval cell and a later extension are outside stage 1

On OMP an `eval` cell runs shell commands that no `tool_call` event shows, and an extension that loads after Calmer (`-e, config.yml`) can change a call after Calmer allowed it; the barrier is the server-side token and rulesets. The README and `doctor` SHALL state this limit; no rule on the spelling of eval source is added.

**Decisions**: D433, D463, D565, D566

#### Scenario: An eval cell runs a command with no event
- **GIVEN** an `eval` cell that starts a shell command from its own code (wave-0 fixture tests/fixtures/live/clients/omp-hooks.json)
- **WHEN** the cell runs
- **THEN** no `tool_call` event shows the command, and the README and `doctor` have stated that limit

#### Scenario: A later extension rewrites an allowed call
- **GIVEN** an extension that loads after Calmer and rewrites `ev.input` once Calmer has allowed the call
- **WHEN** the call runs
- **THEN** the rewritten command runs, and the README and `doctor` have stated that limit

### Requirement: OMP: stage 1 guards before the data loads

The extension SHALL register its `tool_call` handler first as stage 1, which judges shell tools against the fallback list that hook-wiring.mjs compiles into stage1.generated.mjs, imported statically so that it needs no file read. Until the main extension reports that it is registered, stage 1 SHALL deny every call that the list matches, so that OMP never starts with no guard.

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

Codex fails open on a hook error, so Calmer SHALL treat `calmer.rules` as the second lock there. Codex skips a hook that has no trust record without a message, `codex exec` included, and `--dangerously-bypass-hook-trust` does nothing; a hook deny holds only after the owner has trusted the plugin hooks in `/hooks`, again after every plugin update. Codex locks are best effort until a hook has fired and the canary is green on the machine.

**Decisions**: D069, D201, D218, D242

#### Scenario: A silent Codex hook blocks the release
- **GIVEN** a Codex hook that never fires
- **WHEN** the release gate runs
- **THEN** the release stays blocked and the owner gets options

#### Scenario: An untrusted hook is skipped without a message
- **GIVEN** Codex with plugin hooks that the owner has not trusted in `/hooks` (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json)
- **WHEN** `codex exec` runs a shell call
- **THEN** no hook fires and Codex prints nothing, so the canary stays red and the Codex locks stay best effort

### Requirement: Adapters: a hook-off switch in a file is a stated limit

A switch that turns a client's hooks off from a file or from managed policy is not visible to the guard: the Codex repo config `[features] hooks=false` and Codex managed policy, and on OMP `disabledExtensions`, a project `extensions` list and `tools.approvalMode`. The README and `doctor` SHALL state this limit; a word of the command line or environment that does the same is data of hook-switches.json.

**Decisions**: D433, D463, D566

#### Scenario: A project extensions list is not seen
- **GIVEN** an OMP project whose `extensions` list leaves the Calmer extension out (wave-0 fixture tests/fixtures/live/clients/omp-nested.json)
- **WHEN** a locked action is called
- **THEN** the guard does not see the omission, and the README and `doctor` have stated that limit

### Requirement: Adapters: every tool that runs a command is a shell call under one engine

A tool call SHALL be a shell call when the adapter lists its name (Claude `Bash` and `PowerShell`, Codex `Bash`, OMP `bash`, `eval`, `github`, `gitlab` and `debug`) or when it is no file, read or MCP tool and its input has a `command` field, so that Claude `Monitor` with a command and a tool added later are judged like Bash. A `command` that is not a string SHALL be denied; a `Monitor` call with a `ws` input and no `command` is not a shell call.

**Decisions**: D1057, D1059

#### Scenario: A PowerShell or Monitor command is judged like Bash
- **GIVEN** the push lock set to Never
- **WHEN** Claude calls `PowerShell` or `Monitor` with `git push origin feat/x`
- **THEN** the hook answers with the deny that Bash gets for the same text

#### Scenario: A tool that no adapter lists is judged by its command
- **GIVEN** a tool `Frobnicate` that carries a `command` field, and the push lock set to Never
- **WHEN** it is called with `git push origin feat/x`, and again with a `command` that is not a string
- **THEN** the first call is denied by the push lock and the second as unreadable

#### Scenario: A WebSocket watch runs no command
- **GIVEN** a `Monitor` call with a `ws` input and no `command`
- **WHEN** the hook judges it
- **THEN** it is not a shell call and the hook allows it

### Requirement: Adapters: PowerShell text is read as shell text and never skips the engine

The text of a `PowerShell` or `Monitor` call SHALL be read by the same POSIX shell reader as Bash. Text that the reader cannot parse and that holds a locked command SHALL take the engine's unresolved rule (ask or deny), never allow. This requirement does not claim that a wrapper which the reader parses as plain words (`iex`, `pwsh -c`, `cmd /c`, a `ForEach-Object` block) is read through.

**Decisions**: D1058

#### Scenario: Unparsable PowerShell text that holds a locked command is not allowed
- **GIVEN** the push lock set to Never
- **WHEN** a `PowerShell` call has the text `Write-Output 'unclosed; git push origin feat/x`
- **THEN** the hook does not allow the call

### Requirement: Adapters: an OMP debug launch is judged as the command that it starts

An OMP `debug` launch SHALL be judged as one simple shell command made of `program` and `args`, each a quoted word. A launch whose `program` or `args` is not text, a `custom_request`, and an `evaluate` in the `repl` context (the default) SHALL take the unresolved rule, because they start a program or run a debugger command that the call does not show. Every other action stays allowed.

**Decisions**: D1162, D1163

#### Scenario: A debug launch of git push is judged like the push in Bash
- **GIVEN** the push lock set to Never
- **WHEN** OMP calls `debug` with the action `launch`, the program `/usr/bin/git` and the arguments `push origin feat/x`
- **THEN** the hook answers with the deny that Bash gets for `git push origin feat/x`

#### Scenario: An argument is one word and a plain launch is allowed
- **GIVEN** the push lock set to Never
- **WHEN** OMP calls `debug` to launch `/bin/echo` with the argument `a; git push origin feat/x`
- **THEN** the hook allows the call, and a real shell runs one echo and no push

#### Scenario: A form that cannot be read exactly is asked about
- **GIVEN** any lock settings
- **WHEN** OMP calls `debug` with `custom_request`, with `evaluate` in the `repl` context, or with a launch whose `args` is not a list of text
- **THEN** the hook asks, and denies when the call has no UI, and never allows

#### Scenario: Passive debug actions stay allowed
- **GIVEN** the push lock set to Never
- **WHEN** OMP calls `debug` with `stack_trace`, `set_breakpoint`, `continue`, or `evaluate` in the `watch` context
- **THEN** the hook allows the call
