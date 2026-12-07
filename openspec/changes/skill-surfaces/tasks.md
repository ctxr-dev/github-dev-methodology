## 1. Surfaces

- [x] 1.1 Write the failing test that a command with no Codex, OMP or Claude surface and no `surfaces: none` fails `validate release`.
- [x] 1.2 Implement the surface generator that reads each command's `meta{description, surfaces, needs}` and writes the Claude command files, the OMP extension command list and the Codex thin skills into the one `plugins/calmer/skills/calmer-<cmd>/` folder set, invoked as `$calmer:calmer-<cmd>`.
- [x] 1.3 Test that every one of the ten user commands, `split` and `contribute` has its three surfaces, that every Codex thin skill sits in `plugins/calmer/skills/` and none in a second skills folder, and that `drift`, `secrets` and `config guard` have none.
- [x] 1.4 Implement tiered help: the quick reference lists the everyday commands and `calmer help --all` lists the maintenance commands.
- [x] 1.5 Register `plugins/calmer/commands/omp.json` as OMP extension commands (`/calmer-<cmd>`) and give `/calmer-init` the native form dialog guarded by `ctx.hasUI`, with a numbered list without a UI. Done by launcher-clients-fence #87: `plugins/calmer/omp/slash.js` registers every table entry, `extension.js` loads it, and `tests/launcher/omp-slash.test.mjs` pins the registration, the dialog behind `ctx.hasUI` and the numbered-list fallback.
- [x] 1.6 Make the error messages that point to a maintenance command name `calmer help --all`. Done for the two refusals of `calmer iterations extend`. The approved-copy part is closed by D747: the owner approved the copy review as written, so the deny sentences of `calmer-word` and `secrets-allow` in `core/authority/sentences.mjs` and the switched-off banner of `core/context/session.mjs` and `core/config/cmd-guard.mjs` stand with their current wording, which the reason cap and the copy gate pin.
- [x] 1.7 Add `description`, `surfaces` and `needs` to the `meta` of the existing command files and drop the named CLI-only exemption of the surface check (`CLI_ONLY_FILES` in `tests/surfaces/lib/surface-table.mjs`).
- [x] 1.8 Test that every flag a surface hint names is a flag its command accepts and that every flag of a command's usage is in its hint or on a stated left-out list (`tests/surfaces/hint-flags.test.mjs`); the `work` hint gained `--confirm`.

## 2. Skill

- [x] 2.1 Write `SKILL.md` and its references: rules, when to ask, quick reference, links; no `xd://` and no client-only tool names (lint test).
- [x] 2.2 Add the question rules (native tool, main thread, option limits, numbered list) and the always-rules with the denial handling.
- [x] 2.3 Add the review round loop, the posted-text style, the `calmer secrets scan` answer, the never-run rule for the switch commands and the verbatim-print rule.
- [x] 2.4 Add the repository-rule test that the skill reads threads and CI logs only through `calmer pr read` and writes commit messages with `-m` or `-F <file>`.
- [x] 2.5 Add the prose-claims gate for the skill, and the validate-release checks of this slice (`skill prose`, `skill surfaces`) and its doctor check function.
- [x] 2.6 Show the row of `core/doctor-checks/skill-surfaces.mjs` in `calmer doctor`. Done by the doctor change #88: `calmer doctor` discovers the check module, and `tests/doctor/end-to-end.test.mjs` asserts a `skill-surfaces` row that is not red.
- [x] 2.7 Make the SessionStart texts readable by the evals, like the skill text that `tests/surfaces/skill.test.mjs` pins. Done: `evals/cases/session-text.mjs:11-22` builds the text of each eval run with `buildSessionContext` (`pinnedSessionText`, `expectedSessionLines`) and `sessionTextShows` reads it against a recorded transcript's `sessionContext`; `tests/evals/session-text.test.mjs` loads it for every catalogue run and from a normalized Claude stream; mutants M1186-M1188 in `tests/mutation/table/evals.mjs:84-86`.
