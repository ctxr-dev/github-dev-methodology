## 1. Adapters and launcher

- [x] 1.1 Write the Claude, Codex and OMP adapters with `denyForm`, floors, result and failed-call events, `askTextMax`, `askLinesMax`, `questionLimits` (14 lines and 1099 characters on Claude and OMP), `shellKeepsCwd` and `payloadCwdFollows` (true on Claude, false on Codex and OMP), the Codex session id from the payload and `detect` that tests the OMP markers before `CLAUDECODE`, equal to the signed exit table.
- [x] 1.2 Write `launcher.sh --client <id>`: the configured check through the account database, the recorded node, the cleared variables, the line protocol, the watchdog and the stamps.
- [x] 1.3 Write node's hook IO: the one deadline, the input-size limit for PreToolUse only, the answer writer that imports `launcher-contract.mjs`, and the block record before the answer.
- [x] 1.4 Write the hook read of `state/switch.json` and the bare `calmer probe` proof.
- [x] 1.5 Launcher cases: every exit and shape of the table under `dash`, `bash` and the platform `sh`; a healthy call returns in under one second; no temporary file holds the payload; the wrapper reads at most 1 MB into a variable and drains standard input before it exits, also for a 60 MB payload under bash 3.2; not-configured cases with and without the early exit give equal decisions.

## 2. Wiring and fallback

- [x] 2.1 Write `hook-wiring.mjs` with `outputs[]`: the Claude hook file, the Codex hook file, `fallback.json` and `stage1.generated.mjs`, with the inline wrapper for each client's `denyForm`.
- [x] 2.2 Wrapper cases: a launcher that is missing, not executable, truncated or a syntax error denies only the fallback list and passes `ls`, `git status` and `npm test`; mid-word quotes and `\/` and `\u` escapes match; a shell payload over the 1 MB read cap is denied while the hook is broken and an Edit over the cap passes.
- [x] 2.3 Matcher test: no row, protected-path rule or MCP scan names `Read`, `Grep` or `Glob`.
- [x] 2.4 Wiring test: expand `${CLAUDE_PLUGIN_ROOT}` and `${PLUGIN_ROOT}`, run the script with the merge call `gh pr merge 1` (deny), delete the script, then run `ls` (passes) and a push of a feature branch (denied).

## 3. OMP extension

- [x] 3.1 Write the extension with stage 1 first, stage 2 in its own `try`, every tool judged except the three read tools, `eval` and `github` extraction, and a masking worker from embedded source that replaces content, `details` and `isError`.
- [ ] 3.2 Cases: a plugin directory deleted after load, a corrupted shard at start, an unparsable main extension (forced push denied, `ls` allowed), thrown errors, the shared stamp fixture against `launcher.sh`, and the two stated limits (an `eval` cell that starts a command, a later extension that rewrites an allowed call). Done: every case except the shared stamp fixture against `launcher.sh`; `tests/fixtures/launcher/stamps.json` is ready and the extension side passes. Open: run that fixture against `launcher.sh`, owned by the launcher-clients-fence slice that writes `launcher.sh`.
- [ ] 3.3 The OMP surface installs from a clean export in a throwaway `HOME`.

## 4. Write fence

- [x] 4.1 Write the fence module: scope, denied tools and targets, main-checkout test by git-dir and common-dir, each target's own toplevel, the session check.
- [x] 4.2 Fence cases for Claude and OMP, including a nested native worktree, a new file, a subagent of the same root session and another session's worktree.

## 5. Secret hooks

- [x] 5.1 Wire the outbound guard, the write guard and the push scan into the PreToolUse path. Open: the seam bodies `createOutbound` and `judgeSecrets` are done and tested in `clients/secret-hooks.mjs`; the call from `runHook` (before the answer is printed) belongs to slice A of this change.
- [x] 5.2 Wire the result handler to PostToolUse and OMP `tool_result` (content, `details`, `isError`), and to Claude `PostToolUseFailure` for the `post` stamp only, with its own 5 s `timeout` and no fallback; Codex has no failed-call event and masks no result. Open: the seam body `maskResult` is done and tested (Claude result, OMP content, `details` and `isError`, Claude failed call and Codex unchanged); the call from `runHook`, the `post` stamp and the 5 s `timeout` of the entry belong to slice A.
- [ ] 5.3 Cases: a seeded token in a tool result (Claude and OMP) and in an OMP failed call never reaches the model request; the Claude failed-call and Codex result limits are stated; a read-then-write-back is denied and an edit of a fixture that already holds a token passes; a 60 MB PreToolUse payload is never allowed; an early-exit fixture per client. Open: the seam cases for a seeded result (Claude and OMP), an OMP failed call, the read-then-write-back and the edit next to a token are done in `tests/launcher/secret-*.test.mjs`; the 60 MB payload and the early-exit fixtures run through `launcher.sh` and `runHook` (slice A), and the stated limits belong to the README and `doctor` text (owned elsewhere). Open: the README and `doctor` statements of the Claude failed-call and Codex result limits and the proof that a seeded token never reaches a live model request (live clients), owned by `doctor` and the release docs; the hook-level cases of this task are in `tests/launcher/hook-seams.test.mjs`, `tests/launcher/secret-result.test.mjs` and `tests/launcher/secret-hooks.test.mjs`.

## 6. Hardening cases and mutants

- [ ] 6.1 Hardening cases C86, C92, C94, C97, C106, C137, C140, C161, C166, C192, C195, C201 and C241. Open: the `calmer init` and `calmer doctor` half of C192 (no record written under a client ancestor), owned by `init-harness` and `doctor`; the other twelve cases have cases in `tests/launcher`.
- [ ] 6.2 Mutants M20, M31, M46, M49, M55, M141 and M156. Open: the rows for these mutants in `tests/mutation/table/`, which is outside this change prefix and owned by `mutation-fake-model`; the killer tests exist and carry the mutant ids in their names (M20 `tests/launcher/launcher.test.mjs`, M31 and M49 `tests/launcher/hook.test.mjs`, M55 `tests/launcher/wiring.test.mjs`, M141 and M156 `tests/launcher/hook-seams.test.mjs` and `tests/launcher/launcher.test.mjs`); M46 also needs the `init` and `doctor` half of C192.
