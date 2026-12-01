## Context

Slice I of the plan (wave 2). Init is the only place where the user changes Calmer's layers through questions. The portable contract is: the agent asks with the client's native question tool, then calls `calmer init` with flags. The CLI itself never prompts for choices, except the terminal-only questions (a home other than `~/.calmer`).

## Layers and activation

- Built-in defaults, then global, org and repo. Each layer file holds only its own overrides; the effective value is resolved on every run by the config registry's `resolve`. Init never copies a value down.
- `init --layer global|org|repo` defaults to repo inside a repository and to global elsewhere.
- A repository is activated by an init at the repo layer (an empty selection is enough). Until then only the locks that the user wrote in the global layer reach it, with `scoped` read as `ask`.
- `init --decline` writes `active: false`. In an activated repository this lowers every repo lock, so it is an authority change: a preview with `touches[]` holding `{type: config, ref: active}` and no settings file, then `--apply <id>`.

## Menu, pages and questions

- `init --menu --json` returns only the categories with a live question for the active profile, marked "overridden here" or "inherited from <place>", paged for `ClientAdapter.questionLimits` by a pure function in the init module.
- Page 1 is fixed: Keep everything as is, Permissions and safety, Pull requests, More choices. A test pins page 1 for every built-in profile and option limit.
- `init --categories a,b --questions --json` emits the questions of those categories. The first option always inherits. `init --answers <json>` takes English option ids and rejects display text.
- Seven categories, ids Q1 to Q7 stable; no category 8 until metrics arrive in v2.1.
- Conditional questions are listed in the spec; Q5.7 and Q5.8 require a change host through `requires: change-host` on the question, so the keys stay in force on every profile while the questions are inert on `branches-only`.
- Texts live in the registry copy files (each at most 300 lines), are frozen in the approved copy file and are checked by a copy-lint test that bans the avoided terms.

## Cards

A card only pre-fills the five lock keys at the layer being edited. `postureOf(effective)` in the init module names a card for display only (menu row, SessionStart line, `status`, `doctor`); an import-rule test fails if the authority module imports it. Writing a card is an authority change: a preview naming the five keys, `--apply`, the native confirmation; on Codex the user runs the command.

## Harness scan

The scan reads an allowlist of paths read-only and never recurses through a client home or reads credentials. The overlap-topics data holds twelve line patterns and, per topic, its category and the registry row that yields. Five topics yield; commit format, worktrees and merging do not and are only quoted by `doctor`. The question is asked only inside a selected category.

## Session context

The context is at most 8,000 characters (Claude spills above 10,000, Codex above about 2,500 tokens). It holds the effective settings, the tracker hint, the line of an active switch with its end time, at most two splitting lines and one line naming the card, always followed by the five lock answers (capitals for anything that is not `ask` or `never`). It also names the known hook switches, the deny-list variables of `git`, a non-default client home variable and a client newer than `testedUpTo`. A default install's banner has no switch line.

## Machine records written by init

- The sentinel `~/.calmer.configured`: one line, the realpath of the home, written by a terminal init before any settings; found through the account database, never through `$HOME`.
- `CALMER_HOME` is read by a terminal init only, for a folder that is empty or missing, with a y/N question for a home other than `~/.calmer`; a folder that holds a `config.json` that init did not write is refused; a `configured 2` sentinel migrates to `~/.calmer` only.
- The `ps` entry of the tool-paths state file: the first record takes the first executable of `/bin/ps` and `/usr/bin/ps`.
- One closing line that recommends a separate fine-grained agent token; never a question.

## Codex rules

Written by init only after the yes (Q5.6) and re-rendered by `config set` when a global `permissions.*` entry changes. Merge rules follow any global merge or auto-merge entry; the allowlist command is always forbidden; commit, push and pull request rules come only from a global `never`; a prefix rule cannot express a scope, so Balanced and Solo work on Codex through the hook and are labelled best-effort until the canary is green. A separate test renders the file for every answer set.

## Scan and rules API

The init command calls these exports. Every function is pure or takes its ports as arguments, and none of them prompts. Paths are absolute. `account` is the home found through the account database, never `$HOME`.

### Harness scan (`scripts/core/harness-scan`)

- `loadTopics(path?)` returns the frozen topic list `{ id, category, yields, patterns, matchers }` and throws when the data is damaged; `topicProblems(value)` returns the problems as text. `category` is an init category id from `CATEGORIES`. `yields` is `null` or `{ key, yourRule, calmer }`.
- `scanHarness({ account, repoRoot = null, skillFiles = [], reader = createReader(), topics = loadTopics() })` returns `{ files, skipped, hits, exclusions }`. `skillFiles` holds the SKILL.md paths of installed plugins. A hit is `{ topic, path, line, quote }` and the quote is filtered by `filterSessionText`. A file is read at most once, even when two allowlisted names reach it.
- `overlapQuestions({ result, topics, selected, roots })` returns one question per yielding topic that has a hit and whose category id is in `selected`: `{ id: "overlap.<topic>", category, topic, key, title, text, why, quotes, options: [{ id: "yours", default: true }, { id: "calmer" }] }`. `roots` is `{ account, repoRoot }` and only shortens paths for display. A quote list holds at most three entries.
- `overlapWrites(topics, answers)` takes `{ [topicId]: "yours" | "calmer" }` and returns `{ [registryKey]: value }` for the caller to write at the layer being edited. It throws a `RangeError` for a topic that never asks or an option id that does not exist.
- `scanLines({ result, topics, roots, answeredKeys = [], all = false })` returns the doctor lines `{ id, level, message }`: the "found none in N files" line, one line per overlap, and with `all` the table and the exclusions.

For `naming.*` the `calmer` value is the row default. For `review.enabled` (`false` for your rule, `true` for Calmer) and `splitting.guide` (`"off"` and `"on"`) the registry rows are not on this base, so the data file carries the values and the release check compares `yourRule` with the row `yield` once the row exists.

### Session context (`scripts/core/context/session.mjs`)

- `buildSessionContext({ active, effective, registry, switches, splitting, env, account, client, guard, codexRules, now })` returns `{ text, length, truncated }`. An `active` other than `true` returns an empty text. `effective` maps registry keys to resolved values, `switches` is `[{ kind: "locks" | "secrets", until }]` with `until` in milliseconds, `client` is `{ id, version, testedUpTo }`, `codexRules` is the result of `checkRulesPath` and `guard` is `{ hookSwitches, gitVariables, gitPrefixes }`. The default `guard` is embedded; the hook passes the authority data when `authority-core` is merged.
- `launchEnvironmentLines({ env, account, guard })` returns the banner lines for launch variables and a moved client home. `isNewerVersion(version, tested)` compares three numeric parts.

### Closing line (`scripts/core/init/token-line.mjs`)

- `tokenLine({ mergeScoped })` returns the one-line recommendation of a separate agent token, never a question. `mergeIsScoped(answers)` is true when a merge key is `scoped`. `tokenClassOf(prefix)` and `tokenClassLine(prefix)` take the prefix class only and never print the token.

### Codex rules (`scripts/core/init/codex-rules.mjs`)

- `renderCodexRules({ global, scriptPath, versionlessPath, template })` returns `{ text, rules, hasMergeRules }`. `global` holds the global-layer entries only, as `{ "permissions.push": "never" }`; a project entry never reaches it. `versionlessPath` is the plugin path without the version folder where the client offers one and wins over `scriptPath`.
- `planCodexRules({ account, env, global, scriptPath, versionlessPath })` returns `{ path, folderExists, action: "create" | "update" | "unchanged", text, current, hasMergeRules, rules }` for the preview. The path is under `CODEX_HOME` when that is absolute, else `<account>/.codex/rules/calmer.rules`.
- `writeCodexRules({ plan, atomic, confirmed })` writes through the `codex-rules` sink kind and returns `{ status, path }` with `status` one of `no-codex-folder`, `not-confirmed`, `unchanged`, `created`, `updated`. `confirmed` must be `true`, which is the yes at Q5.6 after the preview.
- `refreshCodexRules({ account, env, global, scriptPath, versionlessPath, atomic })` re-renders a file that exists and returns `{ status: "absent" }` for a file that does not, so a declined file is never created.
- `checkRulesPath({ text, scriptPath, versionlessPath })` returns `{ state: "match" | "differs" | "unknown", written, running }`. `codexRulesLines({ present, text, scriptPath, versionlessPath, canaryGreen })` returns the doctor lines: the apply-everywhere line, the merge line when merge rules exist, a red line for a path that differs and the best-effort label until the canary is green. The caller passes it only for a Codex install.

### Doctor and release checks

- `initHarnessChecks({ scan, topics, roots, answeredKeys, all, codexRules, env, account, guard, tokenPrefix })` returns the doctor lines of this slice; each part is skipped when its input is missing. `validate release` runs four checks of `commands/validate-release/init-harness.mjs`: the topics against the registry and the categories, the asset and the `codex-rules` sink, every copy line against the approved copy file, and the hook-switch names against the banner.

### Init wiring (`scripts/core/init`)

- `overlap.mjs` calls `scanHarness` once per run, and only when a selected category holds a topic whose yield row exists at the scope. `--categories <ids> --questions` returns the overlap questions of those categories first, as `overlap.<topic>` with the options `yours` (default) and `calmer`; the regular question for the same key carries `when: { question: "overlap.<topic>", options: ["calmer"] }`. `--answers` takes `{ "question": "overlap.<topic>", "option": "yours" | "calmer" }`: both values come from `overlapWrites` and pass the same layer and schema checks as every answer. An answer for a question that was not asked, an unknown option id, a repeated answer and a `yours` answer for a key that a regular answer also sets are refused. Commit format, worktrees and merging are never asked.
- Q5.6 has no registry key (`via: codex-rules`, fact `codex-folder`). The answer `leave` writes nothing. `inherit` and `add` plan the file with `planCodexRules` from the global entries that the answers leave behind. A file that needs writing makes the run a preview: `touches` holds the path of the file and `codexRules` holds the path, the action and the rules. `--apply` writes the settings first, then the file with `writeCodexRules({ confirmed: true })`, and refuses when the rules differ from the preview.
- The script path is the absolute path of the running `calmer.mjs` (`SCRIPT_PATH` in `codex-inputs.mjs`); `ctx.scriptPath` and `ctx.template` replace it. `versionlessPath` stays `null` because no client offers a plugin path without the version folder. The Codex folder is an absolute `CODEX_HOME` or else `<account>/.codex`; the same function sets the `codex-folder` fact.
- A saved or applied run ends with `closingLine(writes)`, which is `tokenLine` with `mergeScoped` taken from the merge answers of that run, and the line is also in `data.closing`. The menu, the questions, a refused answer, a preview and `--decline` print no closing line.
- `ctx.repoRoot` and `ctx.skillFiles` feed the scan. The repository root comes from `git rev-parse --show-toplevel` when `ctx.repoRoot` is not set.

### Wiring that stays open

- `config set` must call `refreshCodexRules` when a global `permissions.*` entry changes. `scripts/core/config/cmd-set.mjs` belongs to `config-registry`, outside this change's prefixes, so `fix/config-registry` wires it: it passes `globalEntries` of the global layer, the script path and the template through `env`, read the way init reads them.
- The scan reads the `SKILL.md` of installed plugins only from `ctx.skillFiles`, which is empty by default: no module reads a client's plugin registry.
- `scanLines` and `initHarnessChecks` have no caller because `doctor` is not on this base, and the SessionStart hook does not call `buildSessionContext` yet. Both callers belong to changes that are not merged on this base.

## Risks

- The home choice is a trust anchor: a planted `CALMER_HOME` would carry planted settings, which is why the terminal init refuses and asks.
- Copy is a deliverable: a change to a registry text without the approved copy file fails the copy test.
