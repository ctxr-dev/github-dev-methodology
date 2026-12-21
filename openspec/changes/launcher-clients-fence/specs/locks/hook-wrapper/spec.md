## Purpose

The inline wrapper that is the first line of every Claude and Codex hook command of Calmer, and the generated fallback list that it applies while the launcher is broken: how it reads and drains the payload, and which calls it denies or lets through when the hook cannot decide.

## ADDED Requirements

### Requirement: Wrapper: the first line of every Claude and Codex hook command

The first line of every Claude and Codex PreToolUse command SHALL be an inline wrapper that hook-wiring.mjs generates for the client's `denyForm`; `onFailure: "block"` SHALL NOT be set. It SHALL read at most 1 MB of the payload into a shell variable, never into a file, pass larger input to node unread and run the launcher on standard input. Exit 0 and a JSON deny pass; exit 2 whose first standard-error line starts with `calmer:` is a decision; anything else takes the fallback.

**Decisions**: D312, D318, D638, D685

#### Scenario: A truncated launcher is a broken hook
- **GIVEN** a launcher that is missing, not executable, truncated or a syntax error
- **WHEN** a call runs through the wrapper
- **THEN** the wrapper takes the fallback and leaves no temporary file that holds the payload

### Requirement: Wrapper: standard input is drained before it exits

The wrapper SHALL drain standard input before it exits, whatever it answers, because a Codex hook that exits before it has read more than 64 KiB of its input fails open even after it has printed a deny. A large payload SHALL not be copied through a shell variable: a bash 3.2 copy of 60 MB takes 5.4 s on a fast machine and far longer on a slow one, which would spend the time that the 50 s watchdog gives to node.

**Decisions**: D312, D685, D356

#### Scenario: A deny on a 60 MB Codex payload holds
- **GIVEN** a PreToolUse payload of 60 MB for a Codex shell call that the hook denies (wave-0 fixtures tests/fixtures/live/clients/codex-hooks.json and tests/fixtures/live/clients/all-payload-cost.json)
- **WHEN** the real wrapper and launcher run
- **THEN** the wrapper has read all of its input before it exits, so the deny holds, and no shell variable holds more than 1 MB

### Requirement: Fallback: a call on the list is denied while the hook is broken

fallback.json SHALL be generated, with no hand flag, from the verb-and-subcommand pairs of the pattern rows and from the words of the fixed-ask rows (outside code, `admin`) and of the always-deny forms that remove the server-side barrier. In the broken state the wrapper SHALL deny a shell call that matches it, in the client's `denyForm`, with "Calmer's hook is broken: run `calmer doctor` in a terminal".

**Decisions**: D318, D333, D462

#### Scenario: A split verb is still denied
- **GIVEN** a broken hook
- **WHEN** a shell call `g""h pr m""erge` runs
- **THEN** the wrapper denies it after its own normalization

### Requirement: Fallback: a git or gh call of 200 words or more is denied while the hook is broken

When the hook is broken, the wrapper SHALL deny a shell call in which `git` or `gh` is followed by 200 words or more, in the client's `denyForm` and with the message of every other fallback deny. The generator SHALL write this rule for each of the two programs in front of the pair rules, for Claude, Codex and the first stage of OMP, so a call padded with options is denied and a very long call is judged inside the deadline of the hook.

**Decisions**: D1015

#### Scenario: A git call of 200 words is denied
- **GIVEN** a broken hook
- **WHEN** a shell call has `git` followed by 200 words, whatever they are
- **THEN** the wrapper denies it, and `git status` with a few options passes

### Requirement: Fallback: the calmer rules also read the node call of calmer.mjs while the hook is broken

While the hook is broken, the fallback SHALL deny `calmer merge`, `config guard off`, `secrets`, `pr request-reviews`, `pr round` and, because no question can be shown, `init` and `contribute`, as the bare word `calmer` or as the node call of the script that SKILL.md gives, `node <skill-dir>/scripts/calmer.mjs merge 5`, with any node flags, any path and a global flag (`--json`, `--fast`) between the words. The generator SHALL write this for Claude, Codex and the first stage of OMP.

**Decisions**: D1321, D1322

#### Scenario: The node call of the script is denied
- **GIVEN** a broken hook
- **WHEN** a shell call `node --no-warnings /x/scripts/calmer.mjs --json merge 5` runs
- **THEN** the wrapper denies it, and `node /x/scripts/calmer.mjs status` passes

#### Scenario: The ask rows init and contribute are denied too
- **GIVEN** a broken hook
- **WHEN** a shell call `calmer init` or `node /x/scripts/calmer.mjs --json contribute send` runs
- **THEN** the wrapper denies it with the broken-hook reason, and `npm init -y` passes

### Requirement: Fallback: a shell call over the read cap is denied while the hook is broken

When the hook is broken and the payload of a shell call is over the 1 MB read cap of the wrapper, the fallback cannot inspect it, so the wrapper SHALL deny the call, in the client's `denyForm`, with "Calmer's hook is broken and this call is too large to check: run `calmer doctor` in a terminal". Under the cap the fallback behaves as before; an Edit, a Write and an MCP call over the cap still pass.

**Decisions**: D312, D318, D333

#### Scenario: A large shell call is denied while the hook is broken
- **GIVEN** a deleted launcher and a shell payload of 2 MB
- **WHEN** the wrapper runs it
- **THEN** the wrapper denies it with the too-large reason and does not allow it

#### Scenario: A large Edit still passes while the hook is broken
- **GIVEN** a deleted launcher and an Edit payload of 2 MB
- **WHEN** the wrapper runs it
- **THEN** the wrapper lets it through

### Requirement: Fallback: a broken hook never locks ordinary work

The fallback SHALL judge shell tools only (see the next requirement for the list) after a normalization that drops `'`, `"` and `\`, unwraps `${…}` and `$(…)` and decodes `\/` and `\u` escapes. `ls`, `git status` and `npm test` pass; an Edit, a Write and an MCP call are never judged. While node hangs only shell calls are blocked, and the README and `doctor` say so.

**Decisions**: D312, D328, D355

#### Scenario: Ordinary commands pass
- **GIVEN** a deleted launcher
- **WHEN** `ls` and `git push origin feature` run
- **THEN** `ls` passes and the push is denied with the broken-hook reason

#### Scenario: A PowerShell or Monitor push is denied while the hook is broken
- **GIVEN** a deleted launcher
- **WHEN** Claude calls `PowerShell` or `Monitor` with `git push origin main`
- **THEN** the push is denied with the broken-hook reason, as for `Bash`

### Requirement: Fallback: the wrapper tool list comes from the adapters

The wrapper SHALL select every tool that an adapter lists as a shell tool (Claude `Bash` and `PowerShell`, Codex `Bash`, OMP `bash`, `eval`, `github`, `gitlab` and `debug`) and Claude `Monitor`, which carries a command. hook-wiring.mjs SHALL build that list from the adapters, so that a shell tool an adapter adds is judged by the fallback with no second edit.

**Decisions**: D1172

#### Scenario: Every listed shell tool is denied while the hook is broken
- **GIVEN** a deleted launcher
- **WHEN** any tool that an adapter lists as a shell tool calls `gh pr merge 5`
- **THEN** the call is denied with the broken-hook reason

### Requirement: Fallback: a tool with a command field is a shell call

Like the hook, the wrapper and the OMP first stage SHALL treat a call as a shell call when its tool is no file, read or `mcp__` tool of an adapter and its input has a `command` field, wherever the field stands in the input. The wrapper reads the whole payload up to its cap for the field; the file and read tool names come from the adapters.

**Decisions**: D1172

#### Scenario: An unlisted tool with a command is denied while the hook is broken
- **GIVEN** a deleted launcher
- **WHEN** a tool that no adapter lists, with a long value before its `command`, runs `git push origin main`
- **THEN** the push is denied with the broken-hook reason, and an `Edit`, an `apply_patch` and an `mcp__` call with a `command` key are not judged

### Requirement: Fallback: the OMP first stage reads a command at any depth and in a debug call

The OMP first stage SHALL judge every `command` string that stands anywhere in the input of a tool that no adapter lists as a file, read or `mcp__` tool, and SHALL judge the `command` string of a debug call beside the command that the call launches.

**Decisions**: D1172, D1295

#### Scenario: A nested or debug command is denied while the extension is not loaded
- **GIVEN** the OMP first stage, with the main extension not loaded
- **WHEN** a debug call with `command` set to `git push origin main`, and an unlisted tool with the same text in `input.input.command`, are called
- **THEN** both are blocked with the broken-hook reason, and the same two calls with `ls -la` pass
