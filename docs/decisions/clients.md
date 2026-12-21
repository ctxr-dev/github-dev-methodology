# Decisions: clients

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D071** `active` `rdm doctor` capability detection with version floors (Claude >= 2.1.145, recommended >= 2.1.300; Codex recommended >= 0.148, degrade on 0.134; OMP >= 18.14.1).
- **D073** `active` Writes outside cwd: `rdm doctor` prints exact snippets (Claude additionalDirectories, Codex writable_roots); never edits client config silently.

## Client surface (key-point review part 1; names read as `calmer` per revision 2)

- **D095** `active` 10 user commands, the same set in every client: init, status, work <issue|task>, plan <file|text>, pr <n>, merge <n>, release, config, cleanup, doctor.
- **D096** `active` Namespaced names: Claude `/calm:<cmd>` (plugin `commands/*.md`), OMP `/calm-<cmd>` (extension or `omp.commands`; init uses the native form dialog), Codex thin skills `calm-<cmd>` (exact invocation syntax verified during implementation).
- **D097** `active` One main skill `calm` (rules, when to ask, CLI quick reference, links to references) plus thin command skills only where a client has no slash commands. SessionStart context ≤ 8,000 chars.
- **D098** `active` v1 helper subagents (explorer, plan-reviewer, implementation-auditor) are dropped from v2.0.0.
- **D099** `active` The CLI is tiered: the skill quick reference lists only the ~15 everyday commands. Maintenance commands (repair, gc-state, config move, --reset-ratelimit) appear in `calmer help --all` and in the error messages that point to them.

## D re-examined (local://reject-{state,surfaces,coordination}.md) — owner accepted the full verdict table

- **D117** `deferred` Later: `notify.command`, elicitation on the read-only server, a note file, an OpenSpec importer, tracker export.
  - **v2.1 (§17):** [later] `notify.command`; [later] elicitation on a read-only server; [later] a note file; [later] an OpenSpec importer; [later] tracker export

## Key-point review part 3 (authority + safety) — owner answers

- **D138** `active` Old clients: `doctor` warns loudly, and until the client is upgraded every automatic authority in that client degrades to "ask every time" (e.g. Claude < 2.1.295, where a hook error lets the command through).

## Plan rev 3 review (owner answers 2026-11-24; reports: local://plan3-review-{arch,reliability,simplicity}.md)

- **D201** `active` Codex: the release waits for a confirmed Codex hook proof. The owner's Codex upgrade to ≥ 0.156.1 therefore moves earlier: before the wave that runs client proofs, not at the very end.

## Plan rev 4 re-review (owner answers 2026-11-24; reports: local://plan4-review-{arch,simplicity,reliability}.md)

- **D217** `history` (superseded by D242) Codex rules: merge and push rules are written only when the user set them in global; otherwise only for the user's `never` answers.
- **D218** `active` If the Codex hook never fires, even on ≥ 0.156.1: the release stays blocked. The agent investigates and comes to the owner with options; never a silent release.

## Plan rev 6 re-review (owner answers 2026-11-25; reports: local://plan6-review-{arch,reliability,simplicity}.md)

- **D242** `active` Codex rules: push and pr rules only from global `never`; merge keeps `forbidden` when any global merge entry exists; `calmer … merge` keeps `prompt`. Balanced/Solo work on Codex via the hook, labelled best-effort until the canary is green.

## Plan rev 12 full review (owner answers 2026-11-27; reports: local://plan12-review-{arch,reliability,simplicity}.md)

- **D327** `active` A client that honours neither deny form has its locks "not enforced": `doctor` is red and the release waits, as for Codex.

## Plan rev 14 full review (owner answers 2026-11-27; reports: local://plan14-review-{arch,reliability,simplicity}.md)

- **D342** `active` Wave 0 ends with a one-page per-client exit table (`denyForm`, result masking available, `ask` without a UI, the measured budgets). The owner signs it before wave 1 freezes the adapter fields.

## Plan rev 26 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan26-review-{arch,reliability,simplicity}.md)

- **D428** `active` One failure file per client holds only the last failure. `doctor` prints "last failure <time>" within 48 hours. The daily files, the deletion and the count are removed.
- **D433** `active` Security:
  - Each release ships `integrity.json` with hashes of the plugin files, and `doctor` compares them.
  - A README section recommends a separate fine-grained agent token with no merge right and no default-branch write, and `doctor` shows the token type.
  - `doctor` is red when a client version is newer than the one the wave-0 fixtures cover, and `release` regenerates the exit table and fails on a diff against the adapters.

## Plan rev 27 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan27-review-{arch,reliability,simplicity}.md)

- **D437** `active` A client newer than `testedUpTo` shows a yellow "locks untested on <client> <version>" in `doctor` and one session banner line. Red only for a failed canary or a version below the minimum.
- **D440** `active` Not taken: `doctor --online`.

## Gate 1 tenth pass (rev 38) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D520** `active` Supply sent one low note in its completion message, P10-S1, which is accepted: one clause at l.414 or l.523 says that `doctor`'s Plugin files check reads the plugin folder that the running `calmer.mjs` is in, which is the root that launched the hook.

## Gate 1 thirteenth pass (rev 41a) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D550** `active` P13-L5:
  - For `ps`, a PATH `ps` that differs from a recorded `/bin/ps` or `/usr/bin/ps` gets copy item (73)'s yellow line, not red.
  - With no `ps` at all, `init` and `doctor` print an install line instead of copy item (60). This merges with BB2.

## Wave 0 lock review (2026-12-01)

- **D743** `active` Codex hook proof: the wave-0 probes showed that Codex 0.134.0 fires plugin hooks once they are trusted in `/hooks` and skips untrusted hooks without a message. The proof is therefore "a hook fires on Codex with its plugin hooks trusted in `/hooks`", with no Codex version floor. This replaces the ≥ 0.156.1 condition in D181, D201 and D218; the release still waits for the proof (D201, D218).

## Review round 1 (2026-12-05)

- **D751** `active` The hook timeouts are ceilings, and the review of round 1 settles them as the code and the layout built them, not as the figures of the plan's timing table. The client entry has a `timeout` of 60 s on every entry. The launcher watchdog is 50 s and covers PreToolUse only. The node deadline is 40 s from the start of the process for both hooks. An inner read (a probe, a `git` call, a file read) is at most 30 s. Each ceiling is below the one outside it, so the inner layer always ends first. A limit that is reached never allows: PreToolUse asks on Claude Code and OMP and denies on Codex. This replaces the plan figures of PreToolUse 10 s, PostToolUse 5 s, a deadline of about 3 s and a watchdog of 5 s in D346, D619 and D696. See D749.
- **D917** `active` `doctor` does not compare an installed commit sha with the tag's commit. The pin is proved from the per-file sha256 hashes of `integrity.json` (D462), which `doctor` compares with the files of the plugin folder that the running `calmer.mjs` is in. `integrity.json` holds hashes and no commit, because a commit cannot sit inside the tree that it names (D786), and `doctor` does not fetch. A client that records no sha cannot be asked for one: the OMP registries record no ref and no sha (wave-0 item 13). The limit is stated in the requirement "Doctor: the Plugin files line" of the `doctor` change and in its design. See D433 and D520.

## Review round 2 (doctor)

- **D942** `active` `doctor` reads an earlier-release sentinel (the line `configured 2`) as an old home file and not as lost settings. It prints one yellow line, `sentinel.legacy`, that says the home file is from an earlier release and that `calmer init` in a terminal updates it, and it never says that settings are missing, because init migrates the sentinel to `~/.calmer` and keeps the settings there. The line is yellow because nothing is lost; the line also says that merge and pull request actions stay blocked until init has run, which the hook enforces. `doctor` writes nothing. See D738.
- **D943** `active` The ok line of the recorded tools names only the tools that have a record: node, and each of git, gh and ps that `state/tool-paths` holds. A git or gh that PATH finds and no record holds is a yellow line `records.<tool>`, because Calmer cannot compare it; a tool that PATH does not find and no record holds is not mentioned. See D451 and D462.

## Review round 2 (worktree roots)

- **D925** `active` The row `worktree-removal` of D216 is judged against roots that the hook builds from the lease store. A leased root is the real path of every held lease of every holder and every repository, so a session asks before it removes the work copy of another session. The main root is the main checkout of the repository whose leased work copy or main checkout holds the working folder. The decision context also carries the home of the user (`HOME`, else the home that the system names), so a `~/` word resolves. See D216.
- **D926** `active` The roots of D925 come from the lease store alone and start no git process, so the rule that a call which no lock judges starts no git read for facts holds. The row reads the roots for each unit of a shell call, so the hook pays one walk of the lease store for each call. One walk took 5 to 12 ms for 20 lease folders, 29 to 45 ms for 200 and 210 to 250 ms for 1,000 (a quarter of them held), measured while the machine ran a full test sweep, which is far inside the 40 s deadline of the hook. A change that makes the row read the roots only for a unit that can remove a folder belongs to `authority-core` and is not made by the hook. See D925.
- **D927** `active` Stated limits of D925. A lease store that cannot be read counts as no leases, as in every lease fact of the fence, so no root is known. The main root is known only for a repository that holds a live lease; the main checkout of a repository with no live lease is not a root. A root fact that throws gives the decide-error deny of the engine for the whole call. A folder that holds no lease and is not a main checkout is not judged by this row. See D925 and D216.

## Review round 2 (surfaces)

- **D1010** `active` The command files that may say `surfaces: none` are the 16 names of one explicit sorted list in the release check (`NO_SURFACE_COMMANDS` in `validate-release/skill-surfaces.mjs`). A command that says none and is not on the list fails `validate release` and is named, and a name on the list that has no command, or whose meta no longer says none, fails too. The 16 are `drift` and `secrets` (the commands of D095 that have a command file; `config guard` is a sub-action of `config` and has none), the five members of the `pr` family (`pr-check`, `pr-read`, `pr-request-reviews`, `pr-round`, `pr-watch`, which the surface `pr` covers) and nine CLI helpers that no user types as a slash command (`adopt`, `help`, `iterations`, `naming`, `probe`, `stack-status`, `validate`, `validate-release`, `worktrees`). The spec list of three (`drift`, `secrets`, `config guard`) is incomplete: it names the commands that the user is told have no surface. The surface set stays closed at the 12 commands of the table, so no helper gets a slash command or a skill, and a new name on the list needs a reviewed change of the check and of its test. See D095 and D096.

## Review round 3 (command-running tools)

- **D1057** `active` The review of round 3 for launcher-clients-fence (findings R3-AU-1 and R3-AU2-1) makes every tool that runs a command a shell call judged by the one engine. An adapter lists its shell tools by name (Claude `Bash` and `PowerShell`, Codex `Bash`, OMP `bash`, `eval`, `github` and `gitlab`). A tool that no adapter lists and that is no file, read or `mcp__` tool is a shell call when its input has a `command` field, so Claude `Monitor` and a tool added later are judged from the first call and the catch-all matcher of D688 never leaves a command-running tool to the kind `other`. A `command` that is not a string is denied as unreadable. A `Monitor` call with a `ws` input and no `command` runs no command and is not a shell call. See D688.
- **D1058** `active` The same review reads the text of a `PowerShell` or `Monitor` call with the POSIX shell reader of Bash, so text that the reader cannot parse takes the unresolved rule of the engine (ask or deny when it holds a locked command) and is never allowed. The limit that D1057 leaves: a wrapper that the reader parses as plain words (`iex`, `Invoke-Expression`, `pwsh -c`, `cmd /c`, a `ForEach-Object` block) is not read through, the same as such a wrapper written in Bash; widening the interpreter table of `core/authority/interpreters.mjs` for PowerShell is a change of authority-core and is not made by the hook. See D1057.
- **D1059** `active` The same review covers the tool lists of Codex and OMP. Codex has one shell tool, `Bash`, which also carries `exec_command`, and the file tool `apply_patch`, so no Codex tool is added and the pinned `codex.tool-list` row does not change. OMP adds `gitlab` to `github` as a shell tool, and a `gitlab` `mr_push` is read as `git push` in the first stage and in the hook payload, the way a `github` `pr_push` is; every other `gitlab` op runs no command that a lock names. See D1057.
- **D1106** `active` (amends D1058) PowerShell wrappers are read through, as `sh -c` is. The unwrapper of `core/authority/powershell.mjs` reads as commands the text of `pwsh` and `powershell` (`-c`, `-Command`, `-EncodedCommand` decoded from base64 UTF-16LE, `-File` and a script operand read as a file the way `-f` scripts are), the text of `cmd /c` and `/k` (carets removed), the string argument of `Invoke-Expression` and `iex`, the program and the `-ArgumentList` of `Start-Process` as one command, and the body of every `{ }` script block (`ForEach-Object`, `Invoke-Command -ScriptBlock`, `& { }`, `. { }`, `Start-Job`). Wrappers nest. A script block that starts with a plain variable is not an unresolved command word, since PowerShell uses `$_` as data. D1058 keeps the rule for the text of a `PowerShell` call and no longer states the limit for these wrappers.
- **D1107** `active` (amends D1058) What the reader cannot resolve in a PowerShell wrapper takes the unresolved rule of the engine (ask or deny when a locked command appears, never allow): a variable or substitution in the text, an operand that PowerShell computes (`( )` or `+` in front of `iex`, `pwsh -c`, `Start-Process` or `&`), an `-EncodedCommand` value that is not base64 UTF-16LE text, a `-File` script that is missing, and a pipe into `iex`. The limit that remains: a cmdlet that starts a program or a script from text and that the reader does not name (`Invoke-WmiMethod`, `Invoke-Item`, .NET calls), which the README and `calmer doctor` state in one line (RV-966).
- **D1162** `active` (amends D1059) Review of round 4 for launcher-clients-fence (row R4-AU-6, area au): the OMP `debug` tool starts a process without a `command` field (`action: launch` with `program` and `args`, run by the debug adapter), so a launch of `git push` ran past every lock. OMP now lists `debug` as a shell tool. The extension, the first stage and the hook payload read a `launch` as one simple shell command made of `program` and `args`, each a word: a word of plain characters stays as it is and any other word is single-quoted, so an argument such as `a; git push` is one word and a real shell runs exactly that command. `program` goes through the same reader as a Bash word, so `git`, `/usr/bin/git`, `./git` and `GIT` give the verdict of the same Bash push, and `env`, `timeout` and `sh -c` wrappers are read through. The tool registry of the OMP binary was surveyed: `bash`, `eval`, `github`, `gitlab` and `debug` are the only tools whose input carries a program or a command to start; the other tools (`read`, `edit`, `write`, `ast_edit`, `ast_grep`, `lsp`, `task`, `web_search` and the rest) take no program from the call.
- **D1163** `active` (amends D1059) The `debug` forms that the extension cannot read exactly are never allowed. A `launch` whose `program` is missing or is not text, or whose `args` is not a list of text, a `custom_request` (a raw DAP request that can carry a launch), and an `evaluate` in the `repl` context, which is the default and runs a raw debugger command such as `shell git push`, take the unresolved rule of the engine: ask with a UI, deny without one, in every lock setting. Every other action (`attach`, breakpoints, stepping, `stack_trace`, `variables`, `read_memory`, `terminate`, and `evaluate` in the `watch`, `hover`, `variables` and `clipboard` contexts) runs no command and stays allowed. What a launched program does after it starts is the limit that README and `calmer doctor` already state for a program that the agent starts.
- **D1172** `active` (amends D1057) Review of round 5 for launcher-clients-fence (row R5-SU-2, area su): the fallback wrapper that every Claude and Codex PreToolUse command carries selected its tools by a fixed list (`Bash`, `bash`, `eval`, `github`), so a Claude `PowerShell` or `Monitor` call that carried `git push` or `gh pr merge` passed while the launcher was broken, although the healthy hook judges both like Bash. The wrapper now selects every tool that an adapter lists as a shell tool (Claude `Bash` and `PowerShell`, Codex `Bash`, OMP `bash`, `eval`, `github`, `gitlab` and `debug`) and Claude `Monitor`, which carries a command. hook-wiring.mjs builds that list from the adapters, so a shell tool that an adapter adds is covered by the next generation, and a test fails when a shipped hook file differs from the adapters. A tool that no adapter lists is a shell call for the wrapper, as it is for the hook, when it is no file, read or `mcp__` tool and its input has a `command` field anywhere in the payload (the wrapper reads the whole payload up to its cap, so a long value before the command does not hide it); the file and read tool names come from the adapters, which keeps a Codex `apply_patch`, whose input also has a `command` field that holds the patch text, out of the shell reading. The OMP first stage reads the same rule, and it already covered `bash`, `eval`, `github`, `gitlab` and `debug`. Tests: tests/launcher/fallback-tools.test.mjs; mutants M2290 to M2299.

## Review round 5 (skill text)

- **D1247** `active` The review of round 5 for skill-surfaces (finding R5-OU-20, low, area ou) makes the skill and the review round reference say what the watch exit codes mean after R5-OU-1 and R5-OU-7. An exit 3 at once with `review_pending` and no `(waiting ...)` means that a gate bot did not answer in time or that a configured person was never asked, and the move is `calmer pr request-reviews <pr>` and then the watch again; the text named only a red, a conflict and a stale approval as the agent's own turn, so an agent called the watch again in a loop. Exit 0 for a wait on people holds only when every one of them was asked. Tests: tests/surfaces/skill.test.mjs; mutant M2739.

## Review round 6 (skill text)

- **D1289** `active` The review of round 6 for skill-surfaces (finding R6-OU-8, medium, area ou) makes the prose lint name the short comment flag of `gh pr view` as a raw read. The lint knew `--comments` and not `-c`, so a skill line that said `gh pr view 5 -c` or `gh pr view 5 -wc` passed and sent the agent to read every comment raw. The lint now takes `-c` alone or inside a cluster of short flags, and the other short flags of `gh pr view` stay safe reads. The skill and the round reference say that a wait on people holds when every one of them was asked or left a comment-only review of the current head. Tests: tests/surfaces/prose-lint.test.mjs, tests/surfaces/skill.test.mjs; mutants M2987 and M2988. Cites D1247.

## Review round 6 (the cap on a shell text counts characters)

- **D1256** `active` The review of round 6 for launcher-clients-fence and contribute-fix-back (finding R6-SE-6, low, area se) counts code points, not UTF-16 units, for the cap of 65,536 characters on a shell text (`clients/limits.mjs`) and for the cap of 4,096 characters on `--command` and `--error` (`core/contribute/failing-input.mjs`). A text of exactly the cap that held emoji was refused as too large, although the README and `doctor` say characters. A text is counted by code points only when its length in UTF-16 units is over the cap, and a text of more than twice the cap is refused without counting. README and `doctor` already say characters and stay as they are. Tests: tests/launcher/shell-text-code-points.test.mjs, tests/contribute/failing-input-code-points.test.mjs; mutants M2827 to M2830. Cites D1020.

## Review round 6 (a shell text over the cap is refused on every client)

- **D1258** `active` The review of round 6 for launcher-clients-fence, doctor and docs-readme (low finding L2, area se) denies a shell text of more than 65,536 characters on every client and in every mode of Claude, and no longer asks about it. The hook answered "too large to check" for such a text with the answer for a call that names too many files, which is an ask on Claude and on OMP, so an inline send body that Calmer cannot scan was put to the user as a question, although the outbound spec says that it is denied on every client and never asked. The hook, and the answer for a PreToolUse input above the size limit, now deny when the tool is a shell tool; a call that names more than 512 files keeps its ask (Codex refuses it). README, `doctor` and the approved sentence RV-1190 say it in the same words. Tests: tests/launcher/hook-budget.test.mjs, tests/doctor/limits-stated.test.mjs, tests/docs/readme.test.mjs; mutants M2831 to M2835. Cites D1020, D1024.

## Review round 6 (the target of a call, findings R6-OU-1 and R6-OU-2, area ou)

- **D1281** `active` The review of round 6 for launcher-clients-fence (findings R6-OU-1, high, and R6-OU-2, medium, area ou) makes the hook judge a `gh` or `git` call by the repository it really targets. The target guard and the private-name check of a send read the folder of the session only, so `GIT_DIR=<upstream clone>/.git gh pr merge 7` from another folder was allowed on every client, and a text with a private name sent with that variable was clean. `clients/call-target.mjs` is now the one reader of the target for both guards. It reads the unwrapped call, so also behind `env`, `nohup`, `sudo` and `bash -c`, the folder that `GIT_DIR`, `GIT_WORK_TREE`, `GIT_COMMON_DIR`, `--git-dir` and `--work-tree` name (a `.git` folder stands for the folder that holds it, and a relative value is resolved from the folder of the session) and the repository that `GH_REPO` names, and the call is judged like a call from that folder or to that repository. A target that the reader cannot read with certainty is held like a call to the upstream (ask on Claude, deny on Codex and OMP): a value that the shell builds (a variable, a substitution, a glob, a brace, a tilde or a backslash), an empty value, the variables that change what git reads (`GIT_CONFIG_*`, `HOME`, `XDG_CONFIG_HOME`), and a call that the unwrap cannot read to the end (an unbalanced quote, a nest beyond the depth limit, a run that trips the scan budget). No limit on the length of a call applies: the reader parses the call with the unwrap of the authority check, whose scan budget bounds the cost, and each guard reads the target once for a call however many pieces of it are checked, as D1199 requires. Tests: tests/launcher/call-target.test.mjs, tests/launcher/target-redirect.test.mjs, tests/launcher/upstream-guard-redirect.test.mjs, tests/launcher/hook-gh-flags-cost.test.mjs; mutants M2960 to M2971. Cites D1199.
