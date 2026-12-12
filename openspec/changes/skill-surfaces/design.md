## Context

Slice D, wave 3b: the skill, the references and the surface generator. The README and the install pages belong to the later `docs-readme` change.

## Surfaces

- Claude Code: `/calmer:<cmd>` from plugin command files. OMP: `/calmer-<cmd>` as extension commands; `init` uses the native form dialog guarded by `ctx.hasUI`, with safe defaults preselected, and a numbered list without a UI. Codex: thin skills `calmer-<cmd>` in the plugin's one `skills/` folder beside the main skill, because the Codex manifest takes one skills path; invoked as `$calmer:calmer-<cmd>` (wave-0 fixture tests/fixtures/live/clients/item-07-codex.json).
- The ten user commands are init, status, work, plan, pr, merge, release, config, cleanup and doctor. `split` and `contribute` are the two additions, both explicit only. `drift` is a CLI command and a skill flow; `secrets` and `config guard on|off` are CLI commands only, typed in a terminal.
- One script, `tests/tools/gen/surfaces.mjs`, generates every surface and its description from the `meta{description, surfaces, needs}` that each command file exports. There is no second command table and no file that every slice must edit. `validate release` fails when a command lacks any of the three surfaces, unless its `meta` says `surfaces: none` and its name is on the list of 16 in the check (D1010: `drift`, `secrets`, the five `pr-*` commands and nine CLI helpers).
- v1 helper subagents are dropped from v2.0.0.

## Skill

- One main skill `calmer` holds the rules, when to ask, the quick reference and links to references; thin command skills exist only where a client has no slash commands.
- It never mentions `xd://` or client-only tool names.
- Questions: the agent asks with the client's native question tool, then calls `calmer init` with flags; subagents cannot ask, so questions go through the main thread; the tools limit options (Claude 2 to 4 with a 12-character header, Codex 2 to 3 and only in Plan mode, OMP none), so long questions use a first page and "More choices", and without a tool the same text is a numbered list.
- Always-rules: never approve or dismiss a review, never force-push or use `--no-verify`, never push an empty commit to restart checks, never edit or delete a posted comment, never resolve a person's thread unless Q5.8 allows it. When a hook denies one, the agent says so, gives the user the command from its own call to run in a terminal (the reason carries none) and tries nothing else.
- The one denial that the agent answers itself is a push too large to check: it runs the `calmer secrets scan <id>` that the reason names and pushes again. It never runs `calmer config guard off` or `calmer secrets off`.
- The skill reads review threads and failing CI logs only through `calmer pr read`, writes commit messages with `-m` or `-F <file>` (a repository-rule test enforces it), prints `status`, `worktrees list`, previews and `doctor` tables verbatim, and carries the comment-style rule for posted text.
- Tiered help: the quick reference lists only the everyday commands; maintenance commands appear in `calmer help --all` and in the error messages that point to them.

## Open point

The ownership file of this change lists `SKILL.md`, the references folder and the generator, but not the command files and the Codex skill folders `plugins/calmer/skills/calmer-<cmd>/` that the generator writes into the plugin.
