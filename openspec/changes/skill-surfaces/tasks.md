## 1. Surfaces

- [ ] 1.1 Write the failing test that a command with no Codex, OMP or Claude surface and no `surfaces: none` fails `validate release`.
- [ ] 1.2 Implement the surface generator that reads each command's `meta{description, surfaces, needs}` and writes the Claude command files, the OMP extension command list and the Codex thin skills into the one `plugins/calmer/skills/calmer-<cmd>/` folder set, invoked as `$calmer:calmer-<cmd>`.
- [ ] 1.3 Test that every one of the ten user commands, `split` and `contribute` has its three surfaces, that every Codex thin skill sits in `plugins/calmer/skills/` and none in a second skills folder, and that `drift`, `secrets` and `config guard` have none.
- [ ] 1.4 Implement tiered help: the quick reference lists the everyday commands; `calmer help --all` and the error messages list the maintenance commands.

## 2. Skill

- [ ] 2.1 Write `SKILL.md` and its references: rules, when to ask, quick reference, links; no `xd://` and no client-only tool names (lint test).
- [ ] 2.2 Add the question rules (native tool, main thread, option limits, numbered list) and the always-rules with the denial handling.
- [ ] 2.3 Add the review round loop, the posted-text style, the `calmer secrets scan` answer, the never-run rule for the switch commands and the verbatim-print rule.
- [ ] 2.4 Add the repository-rule test that the skill reads threads and CI logs only through `calmer pr read` and writes commit messages with `-m` or `-F <file>`.
- [ ] 2.5 Add the prose-claims gate for the skill, and the doctor and validate-release checks of this slice; make the skill and the SessionStart texts readable by the evals.
