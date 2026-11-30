## Purpose

The hook layer of Calmer's locks for Claude Code and Codex: one fail-closed launcher, its line protocol with node, the inline wrapper and the generated fallback that keep a broken hook from locking ordinary work, the stamps, the switch read and the timing numbers.

## ADDED Requirements

### Requirement: Launcher: one shell file serves every client

The launcher SHALL be one `sh` file started in exec form as `launcher.sh --client <id>`. It SHALL fail closed and print only with `printf '%s\n'`, never `echo`. Its test SHALL run under `dash`, `bash` and the platform `sh` with reasons that hold `\n`, `\c`, `\\`, `%` and `\u001b`.

**Decisions**: D312, D349, D356

#### Scenario: A hostile reason survives every shell
- **GIVEN** a reason that holds `\n`, `\c`, `\\`, `%` and `\u001b`
- **WHEN** the launcher test runs under `dash`, `bash` and the platform `sh`
- **THEN** the launcher prints the same bytes under each shell

### Requirement: Launcher: an unconfigured machine exits before node

The launcher SHALL look for the sentinel in the home that the account database gives, through the shell `~<user>` expansion for the name that `/usr/bin/id -un` prints, and never through `$HOME`. With no sentinel it SHALL exit 0, write nothing and start no node. A test SHALL show identical decisions with and without this step.

**Decisions**: D208, D555, D742

#### Scenario: A planted HOME does not move the sentinel
- **GIVEN** a sentinel planted under `/tmp/h` and `HOME=/tmp/h` in the hook's environment
- **WHEN** a call reaches the launcher
- **THEN** the launcher reads the sentinel of the account's home and not the planted one

### Requirement: Hook: node runs on every call of a configured machine

With a sentinel, node SHALL run on every call, Edit, Write and MCP calls included, and decide; no shell prefilter exists. The not-configured exit of the launcher is the only early exit.

**Decisions**: D326, D335

#### Scenario: A write call reaches node
- **GIVEN** a configured machine
- **WHEN** an Edit call is made
- **THEN** node judges it and the launcher does not skip it

### Requirement: Launcher protocol: node answers with one JSON line and END

Node SHALL print exactly one line, `{"d":"allow"}`, `{"d":"deny","r":"<reason>"}` or `{"d":"ask","r":"<reason>"}`, then `END`. The launcher SHALL read those two lines, match the answer by its prefix, decode no field and stop. Any other output is a node-stage failure. It SHALL exit 0 with empty standard output only for `allow`.

**Decisions**: D345, D349, D685, D695

#### Scenario: A second answer is ignored
- **GIVEN** node prints a deny line, `END` and then an allow line
- **WHEN** the launcher reads the output
- **THEN** the first answer stands and the call is denied

#### Scenario: A missing END is a failure
- **GIVEN** node exits after an allow line with no `END`
- **WHEN** the launcher reads the output
- **THEN** the launcher takes the node-stage failure path and never allows

### Requirement: Launcher protocol: the deny form is the client's own

The launcher SHALL decide in the one form that the client's `ClientAdapter.denyForm` names: `exit2` (exit 2 and the line `calmer: <reason>` first on standard error) or `json` (a JSON deny on standard output with exit 0), never both. A test SHALL require that the launcher emits exactly that form for each client.

**Decisions**: D318, D334, D345

#### Scenario: Claude ignores standard output of an exit 2
- **GIVEN** a client whose `denyForm` is `exit2`
- **WHEN** the launcher denies a call
- **THEN** it writes `calmer: <reason>` first on standard error and no JSON on standard output

### Requirement: Hook reasons: a rule id and fixed wording only

Node's answer writer SHALL `\u`-escape every character outside printable ASCII and cut the reason at `REASON_MAX`, 400 characters. A reason SHALL be the rule id and the fixed wording of copy.json. Its slots SHALL take only a bounded integer, an escaped and capped label, an id of an existing record or a name from the closed action list. No fragment of the call is echoed.

**Decisions**: D349, D351, D693, D701, D703

#### Scenario: A reason cannot forge an answer
- **GIVEN** a label that holds a newline, `END` and `{"d":"allow"}`
- **WHEN** node writes a deny that carries the label
- **THEN** the output is one line with the characters escaped, and the call stays denied

### Requirement: Hook: a node-stage failure takes the broken-launcher path

A node-stage failure (node missing from the hook's PATH, too old, slower than the watchdog, a crash or a signal before `END`, a failed home lookup, output of any other shape) SHALL overwrite `state/hook-failed.<client>` with the time, best effort, and make the launcher exit 70 with no `calmer:` line. A deny or ask that node answered is never a failure.

**Decisions**: D333, D428, D695

#### Scenario: Node is missing from the PATH
- **GIVEN** a PATH that holds no node
- **WHEN** a call reaches the launcher
- **THEN** the launcher exits 70 and the failure file holds the time of the failure

### Requirement: Launcher: the watchdog of the node stage

On the PreToolUse entry the launcher SHALL run a watchdog of about 5 s, half of the entry's `timeout`. The watchdog's output SHALL go to `/dev/null`; the launcher SHALL kill it after it has checked that the pid is still its own `sleep`, and SHALL answer at once after `END` without waiting for node. A hit takes the broken-launcher path.

**Decisions**: D340, D346, D696

#### Scenario: A healthy call returns at once
- **GIVEN** node answers within the deadline
- **WHEN** the real launcher runs through a pipe
- **THEN** it returns in under one second and leaves no child that holds the hook's output open

### Requirement: Hook: deadline and size of a PreToolUse input

Node SHALL anchor one deadline of about 3 s at the start of its process and set an input-size limit of about 24 MB that applies to PreToolUse only. Above the limit a write or send-class tool (every tool but `Read`, `Grep` and `Glob`, MCP tools included) gets `ask` with "too large to check", and Codex gets `deny`; the other tools pass. A late judgement gets `ask` with "too slow to check", and the answer is always node's own.

**Decisions**: D350, D356, D702

#### Scenario: A 60 MB MCP body is never allowed
- **GIVEN** a PreToolUse payload of 60 MB for an MCP tool
- **WHEN** the real wrapper and launcher run
- **THEN** the call is asked (Codex: denied) inside the hook's `timeout` and never allowed

### Requirement: Launcher contract: one table for the exit codes and tokens

The exit codes of the launcher (0, 2 with the `calmer:` line, 70, every other code as broken), the protocol tokens, `REASON_MAX` and the list of cleared variables SHALL live in launcher-contract.mjs only. Node's answer writer, hook-wiring.mjs and the `COMPATIBILITY.md` generator SHALL import it, and the launcher test SHALL run launcher.sh against every exit and shape of the table.

**Decisions**: D345, D356, D663, D699

#### Scenario: A changed exit code fails a test
- **GIVEN** the table changes an exit code
- **WHEN** the launcher test runs
- **THEN** it fails until the wrapper and the document are regenerated

### Requirement: Wrapper: the first line of every Claude and Codex hook command

The first line of every Claude and Codex PreToolUse command SHALL be an inline wrapper that hook-wiring.mjs generates for the client's `denyForm`; `onFailure: "block"` SHALL NOT be set. It SHALL read at most 1 MB of the payload into a shell variable, never into a file, pass larger input to node unread and run the launcher on standard input. Exit 0 and a JSON deny pass; exit 2 whose first standard-error line starts with `calmer:` is a decision; anything else takes the fallback.

**Decisions**: D312, D318, D638, D685

#### Scenario: A truncated launcher is a broken hook
- **GIVEN** a launcher that is missing, not executable, truncated or a syntax error
- **WHEN** a call runs through the wrapper
- **THEN** the wrapper takes the fallback and leaves no temporary file that holds the payload

### Requirement: Wrapper: standard input is drained before it exits

The wrapper SHALL drain standard input before it exits, whatever it answers, because a Codex hook that exits before it has read more than 64 KiB of its input fails open even after it has printed a deny. A large payload SHALL not be copied through a shell variable: a bash 3.2 copy of 60 MB takes 5.4 s, above the 5 s watchdog.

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

The fallback SHALL judge shell tools only (Claude and Codex shell, OMP `bash`, `eval` and `github`) after a normalization that drops `'`, `"` and `\`, unwraps `${…}` and `$(…)` and decodes `\/` and `\u` escapes. `ls`, `git status` and `npm test` pass; an Edit, a Write and an MCP call are never judged. While node hangs only shell calls are blocked, and the README and `doctor` say so.

**Decisions**: D312, D328, D355

#### Scenario: Ordinary commands pass
- **GIVEN** a deleted launcher
- **WHEN** `ls` and `git push origin feature` run
- **THEN** `ls` passes and the push is denied with the broken-hook reason

### Requirement: Launcher hardening: the recorded node runs

The launcher SHALL run the node that `state/node-path` records and never the node that PATH finds. `calmer init`, `calmer doctor` and `npm run dev:bootstrap` SHALL write the record only when it is missing and only from a terminal; they never replace it silently and the hook writes none. A missing, unreadable or non-executable record is a node-stage failure.

**Decisions**: D451, D455, D462

#### Scenario: A stub node on the PATH is not run
- **GIVEN** a stub `node` first on the hook's PATH that writes a marker file
- **WHEN** a call reaches the launcher
- **THEN** the recorded node answers and the marker file is not written

### Requirement: Launcher hardening: launch variables are cleared

Before it starts node the launcher SHALL clear `NODE_OPTIONS`, `NODE_PATH`, `NODE_EXTRA_CA_CERTS`, `LD_PRELOAD` and `DYLD_INSERT_LIBRARIES`. The list lives in launcher-contract.mjs, and a test compares it with the launcher.

**Decisions**: D451, D455

#### Scenario: NODE_OPTIONS never reaches node
- **GIVEN** `NODE_OPTIONS=--import=file:///tmp/e.mjs` in the hook's environment
- **WHEN** the launcher starts node
- **THEN** node starts without it

### Requirement: Home: the hooks read the home from the sentinel only

The launcher, the hook and the OMP extension SHALL take the Calmer home from the sentinel and from nothing else. They read neither `CALMER_HOME`, nor `CALMER_GUARD`, nor `CALMER_SECRETS`, and no `HOME` word or export moves the sentinel.

**Decisions**: D547, D555, D742

#### Scenario: An environment home changes nothing
- **GIVEN** `CALMER_HOME` set to a planted folder in the environment of a call
- **WHEN** a hook judges the call
- **THEN** it reads the home that the sentinel names

### Requirement: Stamps: one number per file, written after END

After it has read `END` the launcher SHALL write, best effort, one file per fact in `state/`, each holding one time as a number, by a temporary file and a rename: `hook-pre.<client>` only after an `allow`, `hook-doctor.<client>` instead of it when node marked the call `{"d":"allow","k":"doctor"}`, and `hook-post.<client>` for the result entries. A failed write never changes a decision and a corrupt file reads as absent.

**Decisions**: D346, D349, D695

#### Scenario: A denied call leaves no pre stamp
- **GIVEN** a call that node denies
- **WHEN** the launcher answers
- **THEN** it writes no `hook-pre.<client>` file

#### Scenario: A decoy does not stamp doctor
- **GIVEN** the call `echo calmer doctor; ls`
- **WHEN** node judges it
- **THEN** node does not mark it as a doctor call

### Requirement: Stamps: the OMP extension writes the same files

The OMP extension SHALL write the stamp and failure files by the same rules as the launcher. One fixture of stamp and failure-file cases (one number per file, an atomic write, `pre` only for an `allow`, the doctor stamp, a later failure overwriting the failure file) SHALL run against `launcher.sh` and against the extension, and `doctor` SHALL read what both write.

**Decisions**: D349, D695

#### Scenario: Both writers pass one fixture
- **GIVEN** the stamp fixture
- **WHEN** it runs against the launcher and the extension
- **THEN** both leave files that `doctor` reads alike

### Requirement: Switch: the hook honours the switch file only inside its end time

The hook SHALL read `state/switch.json`, `{"v": 1, "guard": <time or null>, "secrets": <time or null>}`, once per call, and honour a switch only while its end time lies in the future and not more than 24 hours ahead. A passed time, a time further ahead, a file that does not parse and an unknown key leave the switch off, so the locks stay on. A switch needs no restart.

**Decisions**: D547, D739

#### Scenario: A far-future time is ignored
- **GIVEN** a switch file whose end time is 48 hours ahead
- **WHEN** the hook reads it
- **THEN** the locks stay on

### Requirement: Probe: calmer probe is always denied and proves the deny

`calmer probe` SHALL be a no-op that the hook always denies. When the hook denies the bare form (the call text `calmer probe` or its long form with the script path, and nothing else) it SHALL write `state/deny-proved.<client>` with the client's version and the call id; the result hook SHALL write `state/deny-ignored.<client>` and remove the proof when it sees a result for that call.

**Decisions**: D455, D462, D726

#### Scenario: A client that runs the denied probe is caught
- **GIVEN** a client that runs the probe despite the deny
- **WHEN** the result hook sees its result
- **THEN** it writes the deny-ignored stamp and removes the proof

### Requirement: Wiring: a catch-all matcher with explicit timeouts

hook-wiring.mjs SHALL generate the Claude hook file with a catch-all PreToolUse matcher that excludes `Read`, `Grep` and `Glob` where the client's matcher can say so, a `timeout` of 10 s for PreToolUse and 5 s for result entries, and the SessionStart matcher `startup|resume|clear|compact` (Codex adds `fork`). Every hook command SHALL carry `--client`, because OMP exports `CLAUDECODE=1`. No rule SHALL name the three read tools.

**Decisions**: D341, D696, D698

#### Scenario: A read-side rule behind the exclusion fails a test
- **GIVEN** a pattern row that names `Read`
- **WHEN** the matcher test runs
- **THEN** it fails

### Requirement: Wiring: every generated file is in the staleness test

hook-wiring.mjs SHALL export `outputs[]` for the Claude hook file, the Codex hook file, fallback.json and stage1.generated.mjs, so that the staleness test covers them, and the hand-written OMP extension SHALL hold no generated text. Codex uses the same catch-all when it accepts one, else the list generated from the dump (`Bash`, `apply_patch`, `mcp__.*`).

**Decisions**: D318, D334

#### Scenario: A stale output fails
- **GIVEN** a changed pattern row and no regeneration
- **WHEN** the staleness test runs
- **THEN** it fails and names the output

### Requirement: Wiring test: the hook runs from the expanded plugin root

A wiring test SHALL expand `${CLAUDE_PLUGIN_ROOT}` and `${PLUGIN_ROOT}`, assert that the script exists and run it with standard input `gh pr merge 1`, expecting a deny. It SHALL then delete the script and run `ls` (passes) and `git push origin feature` (denied).

**Decisions**: D312

#### Scenario: The deleted script is denied only on the list
- **GIVEN** the plugin root with the script deleted
- **WHEN** the wrapper runs `ls` and then `git push origin feature`
- **THEN** the first passes and the second is denied

### Requirement: Timing: the p95 budgets of the hooks

On Claude Code the PreToolUse hook and the result hook SHALL each stay at p95 of at most 150 ms with a real process start, and their sum per call at most 300 ms. A miss goes to the owner. The budgets hold on a quiet machine and a loaded machine can exceed them, which the README and `doctor` SHALL state; the budgets are not widened.

**Decisions**: D330, D335, D696

#### Scenario: A measured miss is reported
- **GIVEN** a measured p95 above 150 ms
- **WHEN** the wave-0 timing check runs
- **THEN** the miss is reported to the owner

#### Scenario: A loaded machine can miss the budget
- **GIVEN** a machine under load (wave-0 fixtures tests/fixtures/live/clients/claude-timing.json and tests/fixtures/live/clients/codex-timing.json)
- **WHEN** the hooks are timed
- **THEN** a p95 above the budget can occur, and the README and `doctor` state that the budgets hold on a quiet machine
