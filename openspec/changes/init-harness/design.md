## Context

Slice I of the plan (wave 2). Init is the only place where the user changes Calmer's layers through questions. The portable contract is: the agent asks with the client's native question tool, then calls `calmer init` with flags. The CLI itself never prompts for choices, except the terminal-only questions (a home other than `~/.calmer`).

## Layers and activation

- Built-in defaults, then global, org and repo. Each layer file holds only its own overrides; the effective value is resolved on every run by the config registry's `resolve`. Init never copies a value down.
- `init --layer global|org|repo` defaults to repo inside a repository and to global elsewhere.
- A repository is activated by an init at the repo layer (an empty selection is enough). Until then only the locks that the user wrote in the global layer reach it, with `scoped` read as `ask`.
- `init --decline` writes `active: false`. In an activated repository this lowers every repo lock, so it is an authority change: a preview with `touches[]` holding `{type: config, ref: active}` and no settings file, then `--apply <id>`.

## Menu, pages and questions

- `init --menu --json` returns only the categories with a live question for the active profile, marked "overridden here" or "inherited from <place>", paged by a pure function in the init module. The page size is the option limit of the question tool: `--limit <n>` (default 4, at least 3), which the agent passes for its client. `ClientAdapter.questionLimits` holds only `textMax` and `linesMax`, the size caps of one question that the hook checks, so it does not give an option count and init does not read it.
- Page 1 is fixed: Keep everything as is, Permissions and safety, Pull requests, More choices. A test pins page 1 for every built-in profile and option limit.
- `init --categories a,b --questions --json` emits the questions of those categories. The first option always inherits. `init --answers <json>` takes English option ids and rejects display text.
- Seven categories, ids Q1 to Q7 stable; no category 8 until metrics arrive in v2.1. A category is listed when the registry holds a row of the name in its `rows` field and the profile has that row's capabilities; Q5 lists the rows named `permissions`, which is the name the registry files give them.
- Conditional questions are listed in the spec; Q5.7 and Q5.8 require a change host through `requires: change-host` on the question, so the keys stay in force on every profile while the questions are inert on `branches-only`.
- Texts live in the registry copy files (each at most 300 lines), are frozen in the approved copy file and are checked by a copy-lint test that bans the avoided terms.
- The registry holds only texts that code prints. The approved copy file also keeps authoring notes that no code prints (the page 1 description, the first-option explanation, the guard note, the work layout descriptions P0 to P6, the pattern help and the overlap question); they stay there as the source of the registry options, and the registry does not copy them. The reviewer line of Q4.2 (`Q4.2-LINE`) is printed by init before Q4.2 for each person who reviewed 3 or more of the last 30 pull requests.

## Bindings to registry rows

- `registry/copy/structure.json` binds a question to one row by `key`, and a row that names its question in `copy` binds it too; a test fails when the two disagree. An answer stores the option id, or the entry of the question's `values` map for that id. Where the ids equal the stored words no map is needed (Q1.2 to `plan.epic_marker`, Q1.3 to `plan.milestone`, Q2.1 to `acceptance.form`, Q2.2 to `readiness.mode`, Q2.3 to `issue_forms.generate`, Q4.8 to `review.draft_first`); the others map: Q3.7 `yes` to `on` and `no` to `off` for `splitting.guide`, Q4.1 `ci-only` to `false` and `reviewers` to `true` for `review.enabled`, Q4.10 `warn` to 5 and `none` to `off` for `wip.review_queue`, and Q5.5 `block` to `true` and `allow` to `false` for `permissions.write_fence`. A test checks that every mapped value passes the schema of its row.
- `review.reviewers` is an object and init stores one option id for a bound question, so Q4.2 cannot be bound alone (the finding of `reviewers-watch`). Q4.2 to Q4.6.1 declare `key: "review.reviewers"` and a `builds` part: `choice`, `kind`, `who`, `when`, `paths` and `more`. `collect` in `answers.mjs` holds those answers back, and `reviewer-map.mjs` assembles them: the ordered list is cut into records at each Q4.6.1 answer, each record becomes one entry per name, every entry passes `entryProblems` of the reviewer planner, and the result is one `set` of the whole map. A refusal writes nothing and reads nothing.
- The write replaces the list of the places above. The map holds the entries of the answer and `null` for each name that a place above holds and the answer drops (the planner skips a `null` entry); "Nobody extra" is `{}` plus those `null`s and the first option is an `unset`. Q4.2 is asked at the organization and the repository, as the row has no global layer.
- After the plan passes, `reviewer-ids.mjs` reads one node id per stored name through `env.exec`: `gh api users/<login> --jq .node_id`, `orgs/<org>/teams/<slug>` for a team, and `--hostname` for a host other than `github.com`. A failed read, an empty answer or `null` stores the entry without `id`, because the planner treats an entry without `id` as unavailable, and adds the `noIdLine` text to the saved lines. A machine with no recorded `gh` reads nothing and stores no ids.
- The first option of Q4.2 comes from `reviewerChoiceOf` on the effective map: no entry is "Nobody extra", one Copilot bot is "Only Copilot", all `human` is "These people", anything else is "Someone else". The menu value of the review category is the answer of Q4.1, its first question.
- `review.mode` is one object with an entry per reviewer kind, so a question may declare `entry`. Q4.7 binds the `bot` entry (`advice` to `advisory`, `must-fix` to `gate`, `approval` to `approvals_count`). `entry-writes.mjs` writes the entry beside the entries that the layer already holds and never reads a layer above; the first option removes only that entry and removes the key when the layer holds nothing else. `holdsBinding` in `questions.mjs` makes a question overridden here, and a place above its holder, only when that layer holds the entry and not just another entry of the row.
- An option may take a typed value: `takes` maps an option id to the kind `number`, and the emitted option carries `input: "number"`. Q4.10 `number` is answered with `{ "question": "Q4.10", "option": "number", "text": "7" }`. `amountOf` in `answer-entry.mjs` accepts digits only and a safe integer, and the schema of `wip.review_queue` refuses 0. An option that takes no value refuses `text`, and an option that takes one refuses an answer without it. A stored number that no option maps shows as the number itself in the first option of the place below.
- Q4.1 binds `review.enabled`, so its gate applies: Q4.2 to Q4.6.1 and Q4.8 are asked only when the effective answer of Q4.1 or an answer in the same call is `reviewers`, and a test fails when any condition names a question that has no row. The review overlap topic yields the same row: `yours` writes `false` and Q4.1 waits for `calmer`. Q4.7 and Q4.10 are asked with reviews off. Q1.2 binds `plan.epic_marker`, a work-items row that plan sync reads, and Q4.9 binds `review.per_person_cap`, a reviewers-watch row that the request planner reads: D161 merged only the waiting limit into Q4.10, so the per-person cap of D132 stays a second limit. Q4.9 keeps its gate on Q4.1, maps `warn` to 5 and `none` to `off` like Q4.10, and takes a typed number the same way. No question asks `review.settle_seconds`, so that row is not bound.

## Cards

A card only pre-fills the five lock keys at the layer being edited. `postureOf(effective)` in the init module names a card for display only (menu row, SessionStart line, `doctor`); `status` shows no card name; an import-rule test fails if the authority module imports it. Writing a card is an authority change: a preview naming the five keys, `--apply`, the native confirmation; on Codex the user runs the command.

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

For `naming.*` the `calmer` value is the row default. `splitting.guide` (`"off"` for your rule, `"on"` for Calmer) and `review.enabled` (`false` for your rule, `true` for Calmer) have their rows on this base, so the release check compares `yourRule` with the row `yield`.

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

### Reviewer map (`scripts/core/init`)

- `planReviewers({ questions, key, inherited, items, inheritId }, problems)` takes the `builds` answers `items` (`{ question, entry }` in the order given) and the names that the places above hold (`inherited`), pushes every refusal on `problems` and returns `{ writes, lookups }`: one `set` or `unset` of `key`, and one `{ key, name, kind, who }` per stored name. `reviewerChoiceOf(map)` returns the Q4.2 option id that an effective map makes, and `copilotLogin()` the bot login that "Only Copilot" stores. `withReviewerIds(writes, lookups, ids)` stamps the ids that were read.
- `identify(env, plan)` in `reviewer-ids.mjs` runs the reads of `plan.lookups` and returns `{ writes, notes }`: `writes` holds `id` in each entry that was read, and `notes` one `noIdLine` per name that was not.

### Wiring, and what stays open

- `config set` calls `refreshCodexRules` when a global `permissions.*` entry changes (`scripts/core/config/cmd-set.mjs`, owned by `config-registry`): it passes `globalEntries` of the global layer, the script path and the template through `env`, read the way init reads them.
- The scan reads the `SKILL.md` of installed plugins only from `ctx.skillFiles`, which is empty by default: no module reads a client's plugin registry.
- `scanLines` and `initHarnessChecks` have their callers: `doctor` discovers `core/doctor-checks/init-harness.mjs` by listing the checks folder, and the SessionStart hook (`clients/session.mjs`) calls `buildSessionContext`.

## Risks

- The home choice is a trust anchor: a planted `CALMER_HOME` would carry planted settings, which is why the terminal init refuses and asks.
- Copy is a deliverable: a change to a registry text without the approved copy file fails the copy test.
