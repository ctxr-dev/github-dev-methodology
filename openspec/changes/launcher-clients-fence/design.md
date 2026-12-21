## Shape

The hook layer has four parts for Claude Code and Codex, and a fifth for OMP.

```
client hook entry
  -> inline wrapper (generated, first line of the command)   reads at most 1 MB into a variable, drains stdin before it exits
       -> launcher.sh --client <id>                          configured? node on every call
            -> node (recorded realpath)                      decides; prints one JSON line and END
       <- allow | deny | ask | exit 70 (broken)
  <- wrapper: pass the decision on, or take the fallback list when the launcher is broken
```

OMP has no launcher. One extension handles `session_start`, `tool_call`, `tool_result` and `input`, writes the same stamp files and keeps stage 1 in front of everything else.

## Launcher

- One `sh` file for every client. Node writes the client's own output object, the stamp names take the client as a parameter, and `denyForm` lives in the generated wrapper. A client whose shell differs, if wave 0 finds one, gets a branch inside the same file.
- Step 1 (configured?) is an optimisation only. The sentinel is found through the account database (`~<user>` expansion for the name `/usr/bin/id -un` prints), never through `$HOME`. With none, exit 0 and start no node. With one, its first line is the home. A test runs the not-configured cases with and without this step and requires equal decisions.
- Step 2 runs node on every call. Node answers Edit and Write aimed at a protected root or the leases directory and scans an MCP tool's input for secrets. There is no shell prefilter.
- Step 3 writes the stamps, best effort, and answers at once. On PreToolUse it stops node, which has nothing left to do.
- The launcher runs the node that `state/node-path` records, with `NODE_OPTIONS`, `NODE_PATH`, `NODE_EXTRA_CA_CERTS`, `LD_PRELOAD` and `DYLD_INSERT_LIBRARIES` cleared. It prints with `printf '%s\n'` and never `echo`.

## Line protocol

Node prints exactly one answer line (`{"d":"allow"}`, `{"d":"allow","k":"doctor"}`, `{"d":"deny","r":"<reason>"}` or `{"d":"ask","r":"<reason>"}`) and then `END`. The launcher reads two lines, matches by prefix, decodes no field and stops. Anything else is a node-stage failure. The tokens, the exit codes, `REASON_MAX` (400) and the cleared variables are one table, `launcher-contract.mjs`, which node's answer writer, `hook-wiring.mjs`, the `COMPATIBILITY.md` generator and the launcher test all use.

A reason is a rule id plus fixed wording; its slots take only numbers, labels and ids that Calmer computed. Node `\u`-escapes everything outside printable ASCII, so nothing in a reason can end the line, forge a second answer or carry a terminal escape.

Deny forms (`ClientAdapter.denyForm`): `exit2` (exit 2 and `calmer: <reason>` first on standard error), `json` (a deny object on standard output, exit 0) or `none` (not enforceable: `doctor` red, release waits). Never both.

## Failure paths

- Node-stage failure (node missing, too old, slower than the 50 s watchdog, a crash or signal before `END`, a failed home lookup, output of another shape): overwrite `state/hook-failed.<client>` with the time and exit 70 with no `calmer:` line.
- The wrapper reads exit 0 as allow, a JSON deny as a decision, and exit 2 with a first standard-error line that starts with `calmer:` as a decision. Anything else (70, 126, 127, a signal) means a broken launcher: for a shell tool the wrapper denies a call that matches the fallback list with "Calmer's hook is broken: run `calmer doctor` in a terminal" and lets every other call through. `onFailure: "block"` is never set.
- The fallback list is generated from the verb-and-subcommand pairs of the pattern rows plus the words of the fixed-ask rows and five form triggers (`$'`, `\x`, `base64`, `eval`, `bash -c`). It judges shell tools only, after a normalization, and is wider than the real rows. What it cannot see (a command built in an earlier call or kept in a script) is the stated limit of the broken state.
- OMP stage 1 is the same list compiled into `stage1.generated.mjs`, imported statically. Stage 2 loads the data in its own `try`; if that fails, stage 1's flagged calls are blocked and the rest pass. Everything is read at start.

## Timing

| What | Value |
|---|---|
| Deadline of one hook process | about 40 s, anchored at process start, for PreToolUse and the result hook |
| Input-size limit | about 24 MB, PreToolUse only; above it a write or send-class tool asks ("too large to check", Codex denies), a late judgement asks ("too slow to check") |
| Watchdog of the node stage | about 50 s, PreToolUse only |
| OMP extension | per call: masking worker start 30 s, result deadline 45 s, watchdog 50 s, in that order; the session and stage-2 watchdogs are 50 s; a limit that is reached fails closed as for the other clients and never lets an unmasked result through |
| Session drift check | the time left before the deadline of node minus the 1 s margin, and 20 s when no deadline is known |
| `timeout` of a hook entry | 60 s on every entry: PreToolUse, PostToolUse, PostToolUseFailure and SessionStart |
| Ceilings, not costs | every limit above is a ceiling: a hook that finishes early pays nothing and a slow machine may use all of it. The order is the client `timeout` of 60 s, then the watchdog of 50 s, then the deadline of node of 40 s, then the reads inside the deadline (a git or scope read gets the smaller of 30 s and the time left minus 1 s). A limit that is reached still fails closed: ask, and deny on Codex, never allow. Speed (p95 of 150 ms for each hook) is measured by the performance gate and by no limit or test timeout |

## Stamps and the canary

One number per file in `state/`, written by a temporary file and a rename: `hook-pre.<client>` after an `allow`, `hook-doctor.<client>` instead for an exact `calmer doctor` call, `hook-post.<client>` for result and failed-call entries. A failed write never changes a decision. `doctor` reads them (see the `doctor` change). One fixture of stamp and failure-file cases runs against `launcher.sh` and against the OMP extension.

The payload canary runs in `clients/hook-payload.mjs` on every Claude and Codex PreToolUse call, after the probe check and while the guard switch is off. It reads the `<client>.hook-payload` row of `assets/contracts` narrowed to `cwd` and `tool_input.command`, the two keys without which no lock can tell where or what a command runs. A missing key denies with the canary reason and writes a broken row to the saved check results, so the cap of every scoped lock of that client follows; a failed write never changes the decision. The OMP extension has no canary.

## Switch and home

The hook reads `state/switch.json` (`{v: 2, guard: {until}, secrets: {until}}`, each key optional, as `core/switch.mjs` reads it) once per call and honours a switch only while its `until` time is in the future and at most 24 hours ahead; any other state, a `v` other than 2 and an unknown key included, leaves the locks on. No environment variable moves the home or turns a lock off. The home comes from the sentinel only.

## Probe

`calmer probe` is always denied. When the hook denies the bare form it writes `state/deny-proved.<client>` with the client version; if the result hook ever sees a result for that call it writes `state/deny-ignored.<client>` and removes the proof.

## Write fence B1

Active only on Claude and OMP, while the repository has live leases and `permissions.write_fence` is on. It denies Edit and Write and Bash `git stash`, `git reset`, `git checkout` aimed at the main checkout (absolute git-dir equal to common-dir) or at another lease's worktree, and names `calmer work`. The session's own lease worktree and its subagents are allowed; a payload `session_id` that differs from the head lease holder is denied with "another session holds this worktree: run `calmer adopt`". The repository is resolved from the payload's `cwd` and the tool's target path, and each target file's own toplevel is resolved with `git -C <dirname> rev-parse`, walking up for a new file.

## Secret hooks

The hooks call the secrets code and own only the wiring. The outbound guard runs on send-class calls; the write guard denies a new mask token in a Write, Edit or MultiEdit; the push scan reads a cleared record first and otherwise scans within the deadline, denying a push it cannot finish with a push record and `calmer secrets scan <id>`. The result hook masks every text part of every tool result as the client delivered it, in 256 KB chunks with a 16 KB overlap; on OMP it replaces content, `details` and `isError`, also for a failed call. Claude `PostToolUseFailure` takes only `additionalContext` and Codex has no failed-call event, so a failed call is not masked there; Codex ignores `updatedToolOutput` and `updatedMCPToolOutput` and masks no result. A client keeps an unmasked copy of a large result on disk. The result entries carry no fallback and their own 60 s `timeout`. These are stated limits in the README and `doctor`.

## Client facts and floors

`ClientAdapter{id, detect, version, floors, questionLimits, shellKeepsCwd, payloadCwdFollows, sessionStartShape, denyForm}` plus the result and failed-call events, `askTextMax`, `askLinesMax` and `testedUpTo`, frozen from the owner-signed wave-0 exit table. `detect` tests the OMP markers before `CLAUDECODE`; the Codex session id is the payload `session_id`. Floors: Claude 2.1.145 (recommended 2.1.300; below 2.1.295 a hook error lets the command through), Codex 0.148, OMP 18.14.1. A client below its floor degrades `scoped` to `ask`. `ask` maps to Claude `ask` (a deny where the payload mode is `bypassPermissions` or `acceptEdits`), OMP `ctx.ui.confirm` (deny without a UI) and a Codex deny with the terminal instruction; Codex and OMP read no mode. Codex skips an untrusted hook until the owner trusts it in `/hooks` (the interactive CLI warns at startup, `codex exec` prints none, D1305) and fails open on a hook error; an OMP `eval` cell and a later extension, and a hook-off switch in a file or managed policy, are stated limits.

## Wave-0 dependencies

Some behaviour is verified in wave 0 and recorded as fixtures: what `ask` does under bypass and headless modes, whether OMP `tool_call` sees `eval` and `github`, each client's failed-call event, whether a matcher can exclude the three read tools, the measured budgets and the exit table. A surprise goes in as an OpenSpec change on this change before wave 2.

## Slice contract

Three slices build this change: A (adapters, launcher, hook IO, wiring, `runHook`), B (the OMP extension) and C (the fence and the secret hooks). A owns every signature below. B and C merge `origin/feat/launcher-clients-fence`, call or fill them and change none without asking A. All paths are under `plugins/calmer/skills/calmer/scripts/` unless they start with `plugins/`.

### Hook entry

`clients/hook.mjs` exports `async runHook({ client, event, payload, env, ports })`.

| Argument | Value |
|---|---|
| `client` | `"claude"`, `"codex"` or `"omp"`: the `--client` argument, never read from the environment |
| `event` | `"PreToolUse"`, `"PostToolUse"`, `"PostToolUseFailure"` or `"SessionStart"`. OMP `tool_call` is `PreToolUse`; OMP `tool_result` is `PostToolUse`, a failed call included (`payload.tool_response.isError`) |
| `payload` | the parsed hook payload. Claude and Codex: the JSON that the client wrote to standard input, as delivered. OMP has no standard input: the extension builds `{session_id, cwd, tool_name, tool_input, tool_use_id, has_ui}` and, for `PostToolUse`, adds `tool_response: {content, details, isError}` |
| `env` | the process environment as a plain object; read for client facts only |
| `ports` | optional overrides of the production ports below; a test passes only the members it fakes |

`runHook` resolves an answer and never prints, exits or writes a client's JSON. A thrown error is a node-stage failure on Claude and Codex (the launcher takes the broken-launcher path) and a block on OMP (the extension fails closed).

| Event | Answer |
|---|---|
| `PreToolUse` | `{ d: "allow" \| "deny" \| "ask", r?: string, k?: "doctor" }`: the line-protocol object. `r` is plain text, at most `REASON_MAX` characters (the answer writer escapes it for the line). The mapping of `ask` is already done: a Claude `ask` under `bypassPermissions` or `acceptEdits` and every Codex `ask` arrive as `deny` with the terminal instruction; an OMP `ask` arrives as `ask` only when `payload.has_ui` is true and as `deny` otherwise, and the extension maps `ask` to `ctx.ui.confirm` |
| `PostToolUse`, `PostToolUseFailure`, `SessionStart` | `{ out: object }`: the client's own output object, `{}` when nothing is replaced. Claude: `{hookSpecificOutput: {hookEventName, updatedToolOutput}}`; OMP: `{content, details, isError}`; Codex: always `{}` for a result |

### Ports

`ports` members, each overridable: `account` (the home folder from the account database), `home` (the Calmer home that the sentinel names, `null` without a usable sentinel), `now()`, `startedAt` (the anchor of the one deadline), `deadlineMs` (40000), `exec` (`createExec({home})` of `core/exec.mjs`, absent without a home), `realpath(path)`, `readScript(path)` (the production reader of `decide`: a regular file of at most 1 MB), `readFile` (`fs.readFileSync`: `readFile(path, "utf8")`, read by the write guard), `switches` (`{guard, secrets}`, each `{active, until}`, from `readSwitches`), `env` (the process environment), `cwd` (the payload `cwd`), `hasUI` (`payload.has_ui === true`) and `config` (the flat effective configuration, set once the state is resolved and absent while the `guard` switch is active). The same merged object is passed to the seams below for one call; slice C documents the members that it reads, with defaults, under "Ports that slice C reads".

The provider data of a PreToolUse call comes from the composition root and from nowhere else, because the imports rule lets only `bootstrap.mjs` and the dispatcher reach the three zones. `providers` is the list of registry entries, by default `productionRegistry()` of `bootstrap.mjs`; `patterns` is `staticGuardPatterns(providers)`; `scopeFacts` is a reader that builds, on its first call only, the provider of the host of the repository through `scopeFactsOf` with one lazy `productionTransport`, so a call that no `scoped` lock judges builds no provider and starts no process. The hosts that a provider owns come from `provider.github.hosts`, which `resolveState` adds to the effective configuration. `maxWaitMs` of the scope read is the time left before the deadline minus 1 s, and never more than 30 s, so that a slow read makes the lock ask with its own reason and not "too slow to check". `ports.gitFacts` and `ports.lease` stay optional and unset: a `scoped` commit, push or pull request step has no git facts and asks.

The transport of that scope read checks what it sends with `ports.masker` when the port is given and with the shared masker of `core/secrets` otherwise, so the secret check that the hook runs is the one that the request layer runs, and a dataset that is too small for it makes the read fail and the lock ask.

The git, lease, ref and preview facts of a decision come from `clients/hook-facts.mjs` and nowhere else. `gitFacts(dirs)` and `refFacts(dirs)` resolve the `-C` folders against the payload `cwd` and read git through the `exec` of the hook, wrapped so that every call gets a timeout of at most 30 s that also ends before the deadline, less the 1 s margin (`clients/hook-git.mjs`: one `rev-parse` for the folder, one `symbolic-ref` for `refs/remotes/origin/HEAD`, no hooks). `lease` is the `held` lease of this session for the working folder (`clients/hook-leases.mjs`). `previewGate(id)` is `gatePreview` over the stored preview, bound to the repository of the working folder, or to the upstream repository for a contribution (`clients/hook-gate.mjs`). Each member is read on its first use and a member that the caller passes is kept. A read that fails is a fact that cannot be read, so the lock asks (Codex: denies) and an apply with no readable preview is denied with the reason of the gate.

### Normalized call

`runHook` hands slice C `call = {tool, kind, text, paths, name, fields, cwd, sessionId, mode, hasUI}`: `tool` is the tool name as delivered; `kind` is `"shell"` (Claude and Codex shell tool, OMP `bash`, `eval` and `github`), `"file"` (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`, `apply_patch`, OMP `edit` and `write`), `"mcp"`, `"read"` (the three read tools) or `"other"`; `text` is the command text of a shell call (else `null`); `paths` lists the target paths of a file call; `name` and `fields` are the MCP tool name and its input; `cwd` and `sessionId` come from the payload; `mode` is the permission mode (Claude, Codex) or `null`; `hasUI` is `payload.has_ui` or `null`.

### Seams that slice C fills

A commits a stub for each; C replaces the body and keeps the signature.

- `core/fence/index.mjs`: `async judgeFence({ client, payload, call, ports })` resolves `{ d: "deny", r: string }` or `null`. A calls it on Claude and OMP only and not while the `guard` switch is active.
- `clients/secret-hooks.mjs`:
  - `createOutbound({ client, ports })` returns the function that becomes `context.outbound` of `decide`, or `undefined`.
  - `async judgeSecrets({ client, payload, call, ports })` resolves `{ d: "deny" | "ask", r: string }` or `null`: the write guard and the push scan. A calls `createOutbound` and `judgeSecrets` only while the `secrets` switch is not active, after `decide`. When `decide` asks, A still calls `judgeSecrets` and a deny of it replaces the ask; an ask of it never replaces one, and when `decide` denies A calls it not at all.
  - `async maskResult({ client, event, payload, ports })` resolves `{ changed: boolean, value?: any }`: `value` is the masked `payload.tool_response` for Claude and `{content, details, isError}` for OMP. Codex and a Claude failed call resolve `{ changed: false }`. A turns `value` into the client's output object.

A node-side answer is printed only after the seam has returned, so a block record that a seam writes before it returns exists before the answer line.

A throw from `judgeSecrets` or `maskResult` is not caught in `runHook`: it is a node-stage failure, so the wrapper applies the fallback list to a PreToolUse call and the client shows a result as it is.

### OMP stage 1

`plugins/calmer/omp/stage1.generated.mjs` is generated by `tests/tools/gen/hook-wiring.mjs` and exports the synchronous `stage1(call)`, `call = {tool: "shell", text}` with the raw command or code text (the list normalizes itself); it returns `{ decision: "deny", reason }` or `null`. The extension imports it statically. For an OMP `eval` or `github` call the extension puts the command text that it extracted into `payload.command_text`, which `runHook` reads before `tool_input.command` and `tool_input.code`.

The plugin has one OMP extension entry, `omp/extension.js` (`omp.extensions` in `package.json` names no other). A syntax error in a stage-1 file (`extension.js`, `calls.js` or `stage1.generated.mjs`) stops that entry from loading and loses every OMP hook; a syntax error in stage 2 loses stage 2 only, and stage 1 keeps blocking the fallback list. The control for the first case is the install test (`tests/launcher/omp-install.test.mjs`), which runs the extension installed from a clean export.

### Other shared names

- `clients/answer.mjs`: `answerLine(answer)` returns the one JSON line (no newline) with every character outside printable ASCII `\u`-escaped and the reason cut at `REASON_MAX`; `escapeReason(text)` does the same for a bare reason string, so the OMP extension can use it for `{block, reason}`.
- `clients/<id>/adapter.mjs` exports `adapter` (built with `createClientAdapter` of `core/ports.mjs`) and `clients/detect.mjs` exports `detectClient(env, payload)`.
- The launcher reads `launcher.sh --client <id> [--event pre|post|failure|session]`; `pre` is the default.

### Ports that slice C reads

Slice C reads these members of the merged `ports` object, each with the default below. A fills them in `runHook`; a test passes only the members that it fakes.

| Member | Default | Read by |
|---|---|---|
| `config` | none | the fence: the flat effective configuration; `permissions.write_fence` set to `false` turns the fence off and any other state keeps it on |
| `env` | `process.env` | the outbound guard (`$NAME` and `${NAME}` expansion) and the masker (exact values) |
| `cwd` | `process.cwd()` | the outbound guard: the payload `cwd`, which `@file` and `--body-file` operands resolve against |
| `hasUI` | `false` | the outbound guard: `payload.has_ui`; an OMP `ask` without a screen is a `deny` |
| `readFile` | `fs.readFileSync` | the write guard: the text of the file on disk, `readFile(path, "utf8")` |
| `masker` | the shipped dataset | tests only |

The fence judges `call.sessionId` against the head lease holder, so a subagent hook payload must carry the root session's id in `session_id`; a `call.sessionId` of `null` cannot prove that the session holds the lease and is denied.
