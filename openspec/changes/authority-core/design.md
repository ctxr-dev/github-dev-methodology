## Tokenizer API

Stable surface of the tokenizer and the unwrapper (tasks 1.1 and 1.2). The modules sit in `plugins/calmer/skills/calmer/scripts/core/authority/`. They are pure: only `option-tables.mjs` reads files (the static `assets/guard/git-options.json` and `gh-options.json`, once). The `decide` module, the protected-path matcher and the launcher call only the functions named here.

Entry points.

- `tokenize(text, tables = shippedTables())` in `tokenize.mjs` returns `{text, unbalanced, markers, heredocs, tokens, segments, blanked, forms, grouped}`. `blanked` is the text with message-flag values and single-quoted or `$'..'` text replaced by blanks; double-quoted text stays. `forms` lists the grouping forms found in `blanked`: `&& || ; | & \n \\\n ( ) { } \` $( ${` and the keywords `if then elif else fi for while until do done case esac select function` at command position. `grouped` is `forms.length > 0`.
- A segment is `{index, start, end, before, after, prefix, vars, words, exports, redirects, program, commands, variableCommand}`. `vars` holds the leading `VAR=` words and the words of `export`, `declare -x` and `typeset -x` as `{name, value, word, origin}` with `origin` `leading` or `export`. `program` is `{name, dynamic, word}` or `null`. `variableCommand` is true when the first word is `$X`, `${X}`, `"$X"` or `$(...)`.
- `segment.commands` comes from `readCommands(segment, tables)`: one `git`, `gh` or `calmer` reading (`calmer` through `binary` or `node`), or three readings marked `speculative: true` (git, gh, calmer) for an unknown first word with at least one argument, or none for a shell, an interpreter, a wrapper or a dynamic first word. A reading has `{tool, program, args, options, operands, values, terminator, unreadable, quotedVariables}`. A git reading adds `{global: {words, dirs, noPager, noOptionalLocks, other}, verb, verbWord, verbUnreadable, builtin, known, config}`. A gh reading adds `{path, canonical, pathWords, unknownVerb, topLevelUnknown, verbWord, verbUnreadable, repo}`. A calmer reading adds `{via, global: {cwd, json, help}, apply, path}`.
- `candidateVerbs(command, tables)` returns the verbs a partly readable verb word can stand for (git verbs and builtins, or the children of the gh path).
- `oneSimpleCommand(call, segmentTest)` returns `{holds, grouped, forms, deny}` with `deny = holds && grouped`. `segmentTest` is `{rows, words}`: `rows` are RegExp, string or function rows from the pattern data, `words` is the fallback command list (the launcher's `fallback.json`). `holdsSegment(text, segmentTest)` is the first half, returned alone.
- `readOptions(words, command, style)` in `options.mjs` returns `{options, operands, values, terminator}`; `style` is `git` or `gh`. An option is `{word, raw, form, base, names, option, exact, ambiguous, known, kind, value, valueWord, inline, data, span}` (`form` is `long` or `short`; a short cluster adds `letter`, `cluster` and `position`). `resolveLong(command, base, style)` returns `{names, option, exact, ambiguous, known, kind}`; `names` holds every candidate of an ambiguous prefix. `hasOption`, `optionsNamed` and `dataSpans` are the readers of that list. `loadTables({gitFile, ghFile})` and `shippedTables()` build the option tables; `compileCommand(options, aliases)` builds one command.
- `unwrap(text, ports = {}, tables = shippedTables())` in `unwrap.mjs` returns `{units, unresolved}`. A unit is `{id, depth, via, parent, kind, text, call, wrapper, source, flavor}`: `kind` is `call` (depth 0), `inner` (a wrapper, a `-c` text, a substitution, a heredoc for a shell, an alias), `script-text` or `interpreter-text`; `call` is the `tokenize` result, or `null` for interpreter text, which is never read as a shell call. `via` names the way in: `call`, a wrapper name (`env`, `sudo`, `eval`, ...), `<wrapper> -S`, `<shell> -c`, `<shell> stdin`, `$(`, `` ` ``, `<(`, `>(`, `git alias`, `git alias !`, `gh alias`, `gh alias !`, `<interpreter> <eval flag>`, `<interpreter> stdin` and `<shell or interpreter> <script path>`. An unresolved entry is `{code, unit, depth, via, detail, conditional}`; `conditional` is true for text that may not be shell at all.
- Unresolved codes: `depth-exceeded` (depth 8, `MAX_DEPTH`), `unparsable`, `unresolved-carrier` (a script operand that is a variable, missing, not a file, unreadable or over `MAX_SCRIPT_BYTES`, 1 MiB), `unresolved-alias` (an alias source the ports cannot read), `unknown-git-verb`, `gh-extension` (a gh verb that is no command and no alias) and `variable-command`. A glob, `.`, `..`, `node --test`, `npm test` and `python -m` are not script operands.
- Ports, all synchronous and injected: `readGitAliases(dirs)` returns the text of `git config --get-regexp ^alias\.` for the `-C` directories of the call (or `null`), `readGhAliases()` returns the text of `gh alias list` (or `null`), `readScript(path, cwd)` returns `{kind: "file", text}` or `{kind: "unreadable"}`, and `cwd`. Without a port the matching lookup is reported as unresolved. `parseAliasListing(listing, tool)` turns a listing into a `Map` of lower-case name to expansion.
- Wrappers read to depth 8: `env` (with `-S`/`--split-string`, `-u`, `-C`), `command`, `builtin`, `exec`, `time`, `timeout`, `nohup`, `nice`, `sudo`, `xargs`, `launchctl asuser`, `eval`, `bash|sh|zsh -c` and a shell reading stdin (heredoc, here-string or `-s`). A heredoc whose consumer is not a shell (`commit -F - <<EOF`, `cat <<EOF`) stays data.

Option reading follows git's parse-options: in a short cluster the first letter that takes a value takes the rest of the cluster (or the next word when it is last and the value is required); an unknown option takes no value; a long option matches a prefix of any length, an exact name beats longer names, an ambiguous prefix names every candidate, and `negatable` options also answer to `no-<name>`. The `gh` table has no prefixes (pflag). A value is data when its option is `-m --message -b --body -t --title -F --body-file` and its word holds no `$(`, backtick or `${`.

Stated limits. The tokenizer reads words; it does not run a shell. Interpreter text (`node -e`, `python -c`, an interpreter reading stdin) and the text of an interpreter script are carried as text with `call: null` and are never parsed as a shell call; the decision module applies the spec rules to them (a locked token in interpreter text asks and never denies; a pattern hit in script text answers with its row's decision). A heredoc read by a program that is not a shell stays data. The specs say that `node .` passes unread and that a directory gets `unresolved-carrier`, which clash for `node .`: the unwrapper passes `.` and `..` unread and reports `unresolved-carrier` for any other operand that is not a readable regular file. A form that the specs do not cover is not read. Where git rejects an abbreviation that the matcher accepts (`git commit --no`), the matcher errs towards the lock.


## Decision API

Stable surface of the decision layer (tasks 3.1, 4.1, 4.2, 5.1, 5.2 and 6.1). The modules sit in `plugins/calmer/skills/calmer/scripts/core/authority/`; `decide.mjs` wires them and `decide-engine.mjs` holds the engine. Add one line per new `context` field to the list below.

- `decide(call, context)` is async and returns `{decision, reason, rule, findings}`. `findings` lists `{rule, decision, reason, unit}` for every match (with `authorityChange` when a row sets it). The first finding of the strictest decision (deny, then ask, then allow) names `rule` and `reason`; an allow has `rule: null` and `reason: ""`. A context with an unknown `client` or no `patterns` list is rejected; a row that throws is a `decide-error` deny. Every deny reason ends with the closing line "If you really want it, run the same command yourself in a terminal." and a reason over 400 characters is cut in the middle, keeping both ends.
- `call` is a string or `{text}` (a shell call, also `{tool: "shell"}`), `{tool: "mcp", name, fields}` (an MCP call) or `{tool, path}` (a file tool call, judged as one unit `{kind: "file-tool", tool, path, call: null}`).
- A row module exports `rows`, an array of `{id, match(unit, context)}`. `match` returns `null` or `{decision, rule, reason}` and may add `action`, `command`, `codexReason`, `mapped` and `authorityChange`. Row ids are unique across modules. `decide.mjs` wires `rows-deny`, `rows-file-tools`, `rows-lock`, `rows-ask`, `rows-ref` and `rows-sentinel`.
- `decideLock({action, authority, scopeFacts, client, cap})` is the pure lock matrix (`lock-matrix.mjs`, exported again by `decide.mjs`) and returns `{decision, reason}`; it throws on an unknown action, authority or client.
- An ask that no row mapped is mapped once by the client: Claude keeps it unless `cap.mode` is `bypassPermissions` or `acceptEdits`, Codex denies it with the fixed sentence (or the row's `codexReason`), OMP keeps it only with `cap.hasUI`. The same mapping serves the locks and the send class.
- `context.client`: `claude`, `codex` or `omp`; required.
- `context.cap`: `{mode?, hasUI?}`, the Claude permission mode and whether OMP has a screen.
- `context.config`: `{setUp, permissions}`; `permissions` holds `commit`, `push`, `pr`, `merge` and `auto_merge`, each `ask`, `scoped` or `never` (a missing key of a set-up repo is `ask`); `setUp: false` applies only the merge, auto-merge, push-to-default and pull request locks, and `scoped` counts as `ask` there.
- `context.patterns`: required array of the change host's GitHub rows `{id, form: gh|graphql|rest, class, step?, send?, when?, unless?, issue?}` with `path`, `name` or `method` and `route`.
- `context.markers`: repo files that switch a row on (`openspec/pin.json` for `npm run merge`).
- `context.lease`: `{branch}`, the branch of this session's leased worktree.
- `context.cwd` and `context.ports`: the working directory and the unwrapper ports (`readGitAliases`, `readGhAliases`, `readScript`).
- `context.gitFacts(dirs)`: optional, returns `{branch, defaultBranch, leased, detached}` or null; a null or a throw means the target cannot be judged and asks.
- `context.scopeFacts({repo, number, selector, maxWaitMs})`: optional, returns the pull request facts or null; `maxWaitMs` is `context.maxWaitMs` capped at 10 s, a later answer or a failure asks.
- `context.previewGate(id)`: optional, returns the preview record of an apply id; an id that cannot be read gets the gate reason.
- `context.outbound(request)`: optional, the outbound scan; absent means the scan is off. The request is `{class, id, text, tiers, unit}` for a shell call and `{class: "mcp", id: "mcp", name, fields, tiers}` for an MCP call. The verdict is `{kind, reason?, codexReason?}` with `kind` one of `clean`, `anchored` (deny), `contextual` and `unresolved` (ask), `too-large` (deny); an error, a throw or an unknown kind is a deny, except for the local class (`git commit`, `git tag`), which falls back to the core rules. A unit that a row already denied is not scanned.
- `context.protectedVerdict(call, context)`: optional, may be async, returns `{hits: [{rule, decision, reason, unit}], exempt, exemptUnits}`; the hits are findings and the units in `exemptUnits` are skipped by every rule.
- `context.units` and `context.classify(unit)`: set by the engine for the rows; `classify` returns `{locks, protectedPath}` for a unit.

## Context

Slice K of the plan (section 6, rev 45) owns the authority core: the code that turns a tool call into a decision. The launcher (slice H1) gathers facts and calls it. The change host (slice GC) supplies the GitHub operation data. The secrets slices own the outbound scan. This change owns the pure parts: the tokenizer, the unwrapper, the protected-path matcher, the decision function, the pattern data and the test matrix.

## Goals / Non-Goals

- Goal: one deterministic answer (allow, ask or deny) for each call, the same on Claude Code, OMP and Codex, with the client differences in one mapping.
- Goal: every rule is data or a small module rule, and every rule has a case in the generated matrix.
- Non-goal: a wall against a determined agent. A program that the agent writes can run a command that the call text does not show. That is a stated limit, and the barrier is on the server (a token with no merge, admin or default-branch write right, and rulesets).
- Non-goal: parsing shell grammar. The tokenizer reads words, blanks quoted data and looks for grouping.

## Decisions

- **Modules** (`core/authority`): `tokenize` (words, leading `VAR=`, quotes, message flags, clusters, prefixes, one simple command), `unwrap` (wrappers to depth 8, `eval`, `$(…)`, backticks, `$'…'`, process substitutions, heredoc consumers, aliases, unknown first words, variable command words, script operands), `protected` (the one resolver `resolveTargets` and the matcher), `decide` (pure), `patterns-git` (reads the guard data), `preview-gate`.
- **Data** (`assets/guard`): `git-options.json` (generated from the pinned git by `tests/tools/gen/git-options.mjs`; per verb the options with no value, a required value or an optional value), `remote-refs.json`, `protected-paths.json`, `readers.json`, `hook-env-allow.json`, `hook-switches.json`, `mcp-write-tools.json`; `fallback.json` is generated by the launcher slice from the verb-and-subcommand pair that each pattern row carries.
- **Decision function**: `decide({action, authority, scopeFacts, client, cap})` returns `{decision, reason}`. It reads the five lock keys only. The outbound scan result is one more input of the same function, with the same Codex and no-UI mapping.
- **Client mapping**: Claude `ask` is `permissionDecision: "ask"`. OMP `ask` is `ctx.ui.confirm` with a UI and deny without one. Codex cannot ask, so `ask` becomes deny with a fixed reason and a terminal instruction. An always-deny row is deny on every client.
- **Reasons** hold a rule id and fixed wording, with slots for numbers, labels and ids from Calmer's own records, and never echo the call. The fixed wording is capped by `REASON_MAX`; the sanitized preview text of the two apply questions is the one exception.
- **One simple command**: a call that holds a locked, push or send segment and also groups is denied before any git process starts, on every client and for every authority value.
- **One resolver**: every protected-path rule calls `resolveTargets`, which cuts words into pieces, expands home forms, resolves relative words against the payload's `cwd` and applies `realpath` to the longest existing prefix. A test hands each caller a recording resolver.
- **State**: the sentinel names the home and has one writer, a terminal `init`. A sentinel with no settings behind it is the vanished state. Merge-class and pull request calls are then denied, other locked calls ask, and the first `init` or `config set` is a native ask.
- **Previews**: for every `--apply <id>` the hook reads `previews/<id>.json` from its own home and denies unless it exists, has not expired and is bound to this repository, session and home. It re-checks the text against the digest, runs the masker and the class filter, and builds the question within `askTextMax` and `askLinesMax`.
- **Leased refs**: one fixed row. A leased branch's tip must be pinned under `refs/calmer/pruned` or be an ancestor of the new value. The launcher gathers the lease, pin and ancestry facts.
- **Tests**: `tests/authority/oracle.json` is hand-written and `expand.mjs` writes the cases; neither is imported by product code. The matrix is full (every action against every authority value on every client), part B runs the fixed rows with all five keys `scoped`, and the sizes are printed and never typed.

## Risks / Trade-offs (the stated prices)

- A closed list of git global options denies a harmless `git -c color.ui=never diff`.
- The any-verb protected-path half asks for `find ~ -name x`, `du -sh ~` and `make install DESTDIR=$HOME`.
- A grouped call with a protected word asks (`cat … | tee out.txt`); the agent sends two calls.
- The exact-word rule denies `find ~/.calmer -name x` and `tar czf x.tgz ~/.calmer` with no yes-path; `ls -R` and `grep -r` pass.
- A `cd` out of the session folder asks, and the hook follows no step.
- The agent cannot set `CALMER_GUARD`, `CALMER_SECRETS` or `CALMER_HOME` in front of a command.
- A false deny has no yes-path, so interpreter text with a locked token asks and never denies.
- Stated limits: a path computed inside a program, read from a file or received on standard input; a program named like a reader earlier on PATH; a program's own working-folder option; the `workdir` argument of a Codex shell call; `CDPATH` set in an earlier call; a force or a skipped check that comes from a git configuration file; a route that no remote-ref form lists; the files that a publish verb or `scp` uploads; `checkout -B`, `switch -C`, `reset --hard` and `git rebase <upstream> <branch>` on a leased branch; client switches that live in files or managed policy.

## Open Questions

- Wave 0 measured the option prefixes on git 2.56.1 and Apple git 2.54.0 (item 12), the nested-client switches of each client (item 9) and the Claude ask under an auto-approving mode; the input-size limit (item 15) and the process names that `ps` prints for each client (item 17) stay with the slices that read them.

<<<<<<< HEAD
## Decision API: fixed rows

Context fields that the fixed rows of `rows-deny.mjs` and `rows-ask.mjs` read. A row reads no setting, so no field below is a posture or a lock key. Each row module exports `rows`, an array of `{id, match(unit, context)}`; `match` returns `null` or `{decision, rule, reason}`. Every deny of these rows carries `mapped: true`, every ask carries `action`, the closed label of `ASK_ACTIONS` that the generic client mapping uses for Codex, and `deny-canary` adds `bare` (true for the bare probe alone). The reason is built by `reasons.mjs` from the slot sentence of the rule in `sentences.mjs`.

- `context.units`: the `units` array of the same `unwrap()` result, indexed by `unit.id`. The rows use it to read the words in front of a wrapper (`HOME=/x env git status`) and to see that a `git` alias was expanded. Without it, a variable that stands before a wrapper is not seen.
- `context.cwd`: the working folder of the payload. Relative words of `rm`, `rmdir`, `find -delete` and `git worktree remove` resolve against it, after the `-C` folders of the call.
- `context.home`: the home folder, for the `~` words of the worktree-removal row.
- `context.calmerRepo`: `true` when the repository of the call holds `openspec/pin.json`. The dev-script literal of the lifecycle row and the outside-code row run only then.
- `context.worktreeRoots`: `{leased: string[], main: string | null}`, the absolute roots of the leased worktrees and of the main checkout. Absent, the worktree-removal row matches only `git worktree remove` with two force options.
- `context.readFile(path, cwd)`: returns `{kind: "file", text}` or `{kind: "unreadable"}`, like the `readScript` port. The `gh api` rows read `@file` and `--input` bodies of at most 1 MiB with it; without it a body is unreadable.

## File-tool rows

`rows-file-tools.mjs` exports `rows`, a list of `{id, match(unit, context)}`. `unit` is `{tool, path}` for a file tool (Edit, Write, MultiEdit, NotebookEdit, `apply_patch`, `edit`, `write`, read in lower case), one unit per path. `context` is `{account, calmerHome, cwd, realpath}`; `account` falls back to the account database home, `calmerHome` may be null, `realpath` is an injectable port (default `realpathSync.native`). The one row, `sentinel-file-tool`, is true when the path is the sentinel `<account>/.calmer.configured` or `<calmerHome>/state/switch.json`, by its literal form or its physical form (links followed one step at a time, so `link/..` is the parent of the link target), compared in lower case. It reads no repository setting and no authority value, so it holds in a repo that is not set up and when the repo cannot be resolved. `decide` answers a true match with deny and the reason of copy item 69. Stated limits: a hard link to the sentinel, and a Unicode normalisation difference in a name.
=======
## Decision API

- `context.refFacts(dirs)`: returns the facts that the leased ref-write rows read for the `-C` directories of the call (`tip(name)`, `resolve(name)`, `exists(ref)`, `pins()`, `isAncestor(older, newer)`, `leaseState(branch)`, `unpushed(branch)`, `branches()`); it throws when a fact cannot be read, and the rows then ask. `gitRefFacts({git, cwd, leaseState})` in `ref-facts.mjs` builds it from git and throws on any git status except 0 and 1; the caller supplies a `git` runner with a 10 s limit per read.
- `context.settingsState`: `never-configured`, `configured` or `vanished`, from `loadSettingsState({account})` in `sentinel-state.mjs`; the rows of `rows-sentinel.mjs` act on `vanished` alone.
- `context.lockClasses(unit)`: the lock keys (`commit`, `push`, `pr`, `merge`, `auto_merge`) that the unit falls under, a push, a commit or a ref write to the default branch also counting as `merge`; the vanished rule calls it only in the vanished state.
- `context.protectedVerdict`: when present and not `allow`, the vanished rule treats the call as one that touches a protected path.
- The rows of `rows-ref.mjs` and `rows-sentinel.mjs` follow the result fields of the fixed rows: every deny carries `mapped: true`, every ask carries `action` (the label of its question, free text because these rules are not in `ASK_ACTIONS`), and the vanished rule builds the Codex deny of its asks itself, in the approved wording of M1 and V1.
- The leased ref-write rows deny a target that the shell builds in an unquoted word (the unreadable-word reason, naming no part of the call) and read a double-quoted variable as the plain operand that the tokenizer makes of it, so `git branch -D "$B"` names the text `$B`: a stated limit, while the push row of the matrix decides `update-ref` and `push` forms.
>>>>>>> origin/feat/authority-core-ref
