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

- Node-stage failure (node missing, too old, slower than the 5 s watchdog, a crash or signal before `END`, a failed home lookup, output of another shape): overwrite `state/hook-failed.<client>` with the time and exit 70 with no `calmer:` line.
- The wrapper reads exit 0 as allow, a JSON deny as a decision, and exit 2 with a first standard-error line that starts with `calmer:` as a decision. Anything else (70, 126, 127, a signal) means a broken launcher: for a shell tool the wrapper denies a call that matches the fallback list with "Calmer's hook is broken: run `calmer doctor` in a terminal" and lets every other call through. `onFailure: "block"` is never set.
- The fallback list is generated from the verb-and-subcommand pairs of the pattern rows plus the words of the fixed-ask rows and five form triggers (`$'`, `\x`, `base64`, `eval`, `bash -c`). It judges shell tools only, after a normalization, and is wider than the real rows. What it cannot see (a command built in an earlier call or kept in a script) is the stated limit of the broken state.
- OMP stage 1 is the same list compiled into `stage1.generated.mjs`, imported statically. Stage 2 loads the data in its own `try`; if that fails, stage 1's flagged calls are blocked and the rest pass. Everything is read at start.

## Timing

| What | Value |
|---|---|
| Deadline of one hook process | about 3 s, anchored at process start, for PreToolUse and the result hook |
| Input-size limit | about 24 MB, PreToolUse only; above it a write or send-class tool asks ("too large to check", Codex denies), a late judgement asks ("too slow to check") |
| Watchdog of the node stage | about 5 s, PreToolUse only |
| `timeout` of a hook entry | PreToolUse 10 s, PostToolUse 5 s |
| p95 on Claude Code | PreToolUse 150 ms, result hook 150 ms, sum 300 ms; the budgets hold on a quiet machine and a loaded machine can exceed them |

## Stamps and the canary

One number per file in `state/`, written by a temporary file and a rename: `hook-pre.<client>` after an `allow`, `hook-doctor.<client>` instead for an exact `calmer doctor` call, `hook-post.<client>` for result and failed-call entries. A failed write never changes a decision. `doctor` reads them (see the `doctor` change). One fixture of stamp and failure-file cases runs against `launcher.sh` and against the OMP extension.

## Switch and home

The hook reads `state/switch.json` once per call and honours a switch only while its end time is in the future and at most 24 hours ahead; any other state leaves the locks on. No environment variable moves the home or turns a lock off. The home comes from the sentinel only.

## Probe

`calmer probe` is always denied. When the hook denies the bare form it writes `state/deny-proved.<client>` with the client version; if the result hook ever sees a result for that call it writes `state/deny-ignored.<client>` and removes the proof.

## Write fence B1

Active only on Claude and OMP, while the repository has live leases and `permissions.write_fence` is on. It denies Edit and Write and Bash `git stash`, `git reset`, `git checkout` aimed at the main checkout (absolute git-dir equal to common-dir) or at another lease's worktree, and names `calmer work`. The session's own lease worktree and its subagents are allowed; a payload `session_id` that differs from the head lease holder is denied with "another session holds this worktree: run `calmer adopt`". The repository is resolved from the payload's `cwd` and the tool's target path, and each target file's own toplevel is resolved with `git -C <dirname> rev-parse`, walking up for a new file.

## Secret hooks

The hooks call the secrets code and own only the wiring. The outbound guard runs on send-class calls; the write guard denies a new mask token in a Write, Edit or MultiEdit; the push scan reads a cleared record first and otherwise scans within the deadline, denying a push it cannot finish with a push record and `calmer secrets scan <id>`. The result hook masks every text part of every tool result as the client delivered it, in 256 KB chunks with a 16 KB overlap; on OMP it replaces content, `details` and `isError`, also for a failed call. Claude `PostToolUseFailure` takes only `additionalContext` and Codex has no failed-call event, so a failed call is not masked there; Codex ignores `updatedToolOutput` and `updatedMCPToolOutput` and masks no result. A client keeps an unmasked copy of a large result on disk. The result entries carry no fallback and their own 5 s `timeout`. These are stated limits in the README and `doctor`.

## Client facts and floors

`ClientAdapter{id, detect, version, floors, questionLimits, shellKeepsCwd, payloadCwdFollows, sessionStartShape, denyForm}` plus the result and failed-call events, `askTextMax`, `askLinesMax` and `testedUpTo`, frozen from the owner-signed wave-0 exit table. `detect` tests the OMP markers before `CLAUDECODE`; the Codex session id is the payload `session_id`. Floors: Claude 2.1.145 (recommended 2.1.300; below 2.1.295 a hook error lets the command through), Codex 0.148, OMP 18.14.1. A client below its floor degrades `scoped` to `ask`. `ask` maps to Claude `ask` (a deny where the payload mode is `bypassPermissions` or `acceptEdits`), OMP `ctx.ui.confirm` (deny without a UI) and a Codex deny with the terminal instruction; Codex and OMP read no mode. Codex skips an untrusted hook without a message and fails open on a hook error; an OMP `eval` cell and a later extension, and a hook-off switch in a file or managed policy, are stated limits.

## Wave-0 dependencies

Some behaviour is verified in wave 0 and recorded as fixtures: what `ask` does under bypass and headless modes, whether OMP `tool_call` sees `eval` and `github`, each client's failed-call event, whether a matcher can exclude the three read tools, the measured budgets and the exit table. A surprise goes in as an OpenSpec change on this change before wave 2.
