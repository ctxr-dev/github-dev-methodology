## 1. Adapters and launcher

- [x] 1.1 Write the Claude, Codex and OMP adapters with `denyForm`, floors, result and failed-call events, `askTextMax`, `askLinesMax`, `questionLimits` (14 lines and 1099 characters on Claude, 14 lines and 1000 characters on OMP), `shellKeepsCwd` and `payloadCwdFollows` (true on Claude, false on Codex and OMP), the Codex session id from the payload and `detect` that tests the OMP markers before `CLAUDECODE`, equal to the signed exit table.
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
- [x] 3.2 Cases: a plugin directory deleted after load, a corrupted shard at start, an unparsable main extension (forced push denied, `ls` allowed), thrown errors, the shared stamp fixture against `launcher.sh`, and the two stated limits (an `eval` cell that starts a command, a later extension that rewrites an allowed call). The shared stamp fixture `tests/fixtures/launcher/stamps.json` runs against the extension in the OMP tests and against the real `launcher.sh` on each client in `tests/launcher/launcher-stamps.test.mjs`.
- [x] 3.3 The OMP surface installs from a clean export in a throwaway `HOME`: `tests/launcher/omp-install.test.mjs` exports HEAD, installs the plugin into a throwaway OMP home, runs a session on a fake model and finds the `hook-pre.omp` and `hook-post.omp` stamps and no `hook-failed.omp`.
- [x] 3.4 Register the generated `commands/omp.json` entries as OMP slash commands in the extension (`omp/slash.js`, loaded beside the hooks so a failure there never costs the stage-1 denials): each `calmer-<cmd>` sends its prompt with `{args}` replaced, and `calmer-init` opens the native form dialog only behind `ctx.hasUI` and a `formDialog` function, else sends the prompt with a numbered-list line; `tests/launcher/omp-slash.test.mjs` runs it on the OMP extension test kit. The field shape of the form is not measured live (the fixture only shows an empty form accepted).

## 4. Write fence

- [x] 4.1 Write the fence module: scope, denied tools and targets, main-checkout test by git-dir and common-dir, each target's own toplevel, the session check.
- [x] 4.2 Fence cases for Claude and OMP, including a nested native worktree, a new file, a subagent of the same root session and another session's worktree.

## 5. Secret hooks

- [x] 5.1 Wire the outbound guard, the write guard and the push scan into the PreToolUse path: `runHook` calls `judgeSecrets` before it returns the answer, unless the `secrets` switch is active.
- [x] 5.2 Wire the result handler to PostToolUse and OMP `tool_result` (content, `details`, `isError`), and to Claude `PostToolUseFailure` for the `post` stamp only, with its own 60 s `timeout` and no fallback; Codex has no failed-call event and masks no result. `runHook` calls `maskResult` for a result and the launcher writes the `post` stamp; the generated wiring gives the result entries the 60 s `timeout`.
- [ ] 5.3 Cases: a seeded token in a tool result (Claude and OMP) and in an OMP failed call never reaches the model request; the Claude failed-call and Codex result limits are stated; a read-then-write-back is denied and an edit of a fixture that already holds a token passes; a 60 MB PreToolUse payload is never allowed; an early-exit fixture per client. Done: the seeded result (Claude and OMP), the OMP failed call, the read-then-write-back and the edit next to a token run in `tests/launcher/secret-*.test.mjs` and `tests/launcher/hook-seams.test.mjs`; the 60 MB payload and the early-exit fixture per client run through the real launcher in `tests/launcher/launcher.test.mjs`; the Codex result limit is stated in `README.md:206` and by the doctor lines `plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs:41` and `:43`, and the Claude failed-call limit in `README.md:211-212` and `plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs:44`, with the approved copy RV-800 to RV-804 and the checks in `tests/docs/masking-limits.test.mjs`. Open: the real-client run at e2e:live must show that a seeded token in a tool result (Claude and OMP) and in an OMP failed call never reaches a live model request; `e2e/clients/seed.mjs` (a tool result) and `e2e/clients/failed-seed.mjs` (an OMP failed call) fail a run in which a request holds the seeded token and a run in which the seeded file never reached the model, and `tests/e2e/clients-seed-canary-ask.test.mjs` and `tests/e2e/clients-failed-seed.test.mjs` prove that they can fail, but no real client has been run through either
- [x] 5.4 Let a secret deny outrank a lock that only asks: when `decide` asks, `runHook` still calls `judgeSecrets` (unless the `secrets` switch is active) and answers its deny; a lock deny stands and no secret hook runs after it; an ask of the secret hooks never replaces the lock's ask. Cases in `tests/launcher/secret-order.test.mjs`: a push whose diff holds a token is denied on Claude and OMP while `permissions.push` asks, Codex still denies, a clean push still asks, `never` keeps its own reason, the `secrets` switch keeps the ask, and the block record exists before the answer.
- [x] 5.5 Run the secret check as well when the deny of a lock stands for an ask that the client cannot show: `runHook` reads the `asked` mark of the verdict (`authority-core`), runs `judgeSecrets` as it does after an ask and prints a plain `{d, r}` answer. Cases in `tests/launcher/secret-order.test.mjs` for Codex, Claude in `bypassPermissions` and `acceptEdits`, and OMP with no UI: the secret reason and its block record, the terminal instruction for a clean push, the reason of a `never` lock, and the `secrets` switch; the mutants M271 (four rows) in `tests/mutation/table/launcher-clients-fence.mjs`.

## 6. Hardening cases and mutants

- [x] 6.1 Hardening cases C86, C92, C94, C97, C106, C137, C140, C161, C166, C192, C195, C201 and C241: the cases are in `tests/launcher` (C86 in `hook-account.test.mjs`, the hook half of C192 in `hook-seams.test.mjs`). Open: the `calmer init` and `calmer doctor` half of C192 (no record written under a client ancestor), owned by `init-harness` and `doctor`.
- [x] 6.2 Mutants M20, M31, M46, M49, M55, M141 and M156: `tests/mutation/table/launcher-clients-fence.mjs` holds 24 rows, and `node tests/mutation/run.mjs --only M20,M31,M46,M49,M55,M141,M156` kills every one of them with the named test of `tests/launcher`. Open: the `init` and `doctor` half of M46 (C192) and the `doctor` half of M31 (a missing proof counted as proved), owned by `init-harness` and `doctor`.

## 7. Provider data from the composition root

- [x] 7.1 Take the registry, the static guard patterns and the scope facts of a `scoped` lock decision from `bootstrap.mjs` in `clients/hook-providers.mjs`, delete `clients/registry.mjs`, drop the provider import from `clients/context.mjs`, add `provider.github.hosts` to the resolved state and give the scope read the time left before the hook deadline. Cases in `tests/launcher/hook-providers.test.mjs` and, through the real GitHub provider and transport with a fake `gh`, in `tests/launcher/hook-production.test.mjs`; the imports zone rule is green.

## 8. Session context lines

- [x] 8.1 Feed the SessionStart context its `splitting` lines (`guideLines` of the resolved `splitting.guide`, none when `off`) and, on Codex only, the `codexRules` path comparison of the rules file in the account's Codex folder against the running plugin; `tests/launcher/session-lines.test.mjs` runs `runHook` SessionStart on a throwaway home for all three clients.

## 9. Drift in the hooks

- [x] 9.1 PreToolUse lowers every scoped lock through `capAuthority` over the saved check results (`clients/drift-cap.mjs`); a missing, corrupt or newer file caps, and the hook never moves or rewrites it
- [x] 9.2 SessionStart runs the session tier at most once per 24 hours inside the hook time budget and adds the first open group's notice once (`clients/drift-session.mjs`)
- [x] 9.3 The hook-payload canary on every PreToolUse call (a payload without `cwd` or, for a shell tool, `tool_input.command` is a deny with the canary reason and a broken `<client>.hook-payload` row in the saved check results, which caps the scoped locks of that client). Done in `clients/hook-payload.mjs`, called by `clients/hook.mjs` after the probe check on Claude and Codex, and off while the guard switch is on (`tests/launcher/hook-payload.test.mjs`). Limits: the canary reads only `cwd` and `tool_input.command` of the row, because a missing `session_id` already asks through the lease check; the other keys of the row (`hook_event_name`, `session_id`, `tool_name`, `tool_input`) are checked by the doctor tier only; the OMP extension builds its own payload and has no canary; PostToolUse and SessionStart have none.

## 10. Contribution guard

- [x] 10.1 Compose the outbound `extraCheck` from the `contrib/<id>` records and `checkPrivateStrings` (`clients/secrets/upstream-guard.mjs`; the kit now carries `exec`): a text to the upstream is denied with the private-strings stop under every permission value and reads no switch. The target comes from `-R`, `--repo`, `GH_REPO` (also inline), a URL, a REST path, an unmappable path or node id, and the `owner` and `repo` of a GitHub MCP call; a call with no target is decided by the remotes of the working directory; a heredoc on the sending command is read too. Case C222 in `tests/launcher/upstream-guard*.test.mjs`. The record list comes from `listRecords` in `core/contribute/record.mjs`.

## 11. Facts of the hook

- [x] 11.1 Build the git, lease, ref and preview facts in the hook path from the existing seams (`clients/hook-facts.mjs`, `hook-git.mjs`, `hook-leases.mjs`, `hook-gate.mjs`): `gitFacts`, `lease`, `refFacts` and `previewGate` of the decide context, each read on first use, bounded by the time left before the deadline and closed on a failure. `tests/launcher/hook-facts.test.mjs` runs `runHook` PreToolUse on a throwaway home with a real repository and a real lease, for Claude and Codex payloads.

## 12. The secret hooks while the guard is off

- [x] 12.1 While the guard switch is off and the secrets switch is on, PreToolUse judges each call with `decideSecretsOnly` of the authority core and no lock, fence or protected-path judge (`judgeSends` in `clients/hook.mjs`), so a send of a secret, a command that cannot be read and a script run stay denied on Claude, Codex and OMP (D547, D739). `tests/launcher/guard-off-secrets.test.mjs` runs `runHook` PreToolUse for the four send inputs, a push of a seeded commit, `$GIT push`, `bash -c "$CMD"` and `bash script.sh`, and pins that a clean call, a call that a lock would hold and every call with the secrets switch off are allowed.
