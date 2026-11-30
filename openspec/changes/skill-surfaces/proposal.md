## Why

An agent only behaves as Calmer intends if the skill tells it the rules and every client offers the same commands. The commands must come from one declaration each, so that a new command cannot be missing from one client, and the skill must say the same on every client without naming tools that only one client has.

## What Changes

Wave 3b, slice D (skill and surfaces). It adds two capabilities:

- `clients/surfaces`: the ten user commands and the two explicit-only additions, the per-client names (`/calmer:<cmd>` on Claude Code, `/calmer-<cmd>` on OMP, `calmer-<cmd>` thin skills on Codex, invoked as `$calmer:calmer-<cmd>`), the generator that builds every surface from each command's `meta`, and tiered help.
- `clients/skill`: the main skill `calmer`, its question rules, always-rules, denial handling, review round loop, posted-text style and verbatim-print rule.

It owns `SKILL.md`, the skill's references folder, the surface generator and its sink, doctor and validate-release checks.

## Impact

- Needs `change-host`, `reviewers-watch`, `outcomes-attention`, `launcher-clients-fence` and `work-items`, because the skill describes their commands.
- `SKILL.md` and the contribute reference are handed to `contribute-fix-back` after this change, which adds about 10 lines for `contribute`.
- The command files and the Codex skill folders that the generator writes are not listed in this change's ownership prefixes; see the report of the conversion shard.
