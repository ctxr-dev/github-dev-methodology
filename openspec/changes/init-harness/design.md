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

## Risks

- The home choice is a trust anchor: a planted `CALMER_HOME` would carry planted settings, which is why the terminal init refuses and asks.
- Copy is a deliverable: a change to a registry text without the approved copy file fails the copy test.
