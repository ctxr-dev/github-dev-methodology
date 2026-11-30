# process/generated-files Specification

## Purpose
The files that `openspec init` generates for Claude Code, Codex and OMP are committed, patched so that every archive goes through the guarded script, hidden from `npx skills add`, and pinned by digest. Three guards keep the files, the pin and the OpenSpec binary honest.

## Requirements

### Requirement: Regeneration runs against a throwaway profile

`npm run openspec:regen` (`tests/tools/openspec/regen.mjs`) SHALL run the OpenSpec binary against a throwaway `HOME` and `XDG_CONFIG_HOME` that hold the committed `openspec/profile.json` as the global config, so that the owner's global profile is never read or changed. It SHALL run `openspec init --tools claude,codex,oh-my-pi` there, patch the output, write it into the repository and rewrite `openspec/pin.json`.

**Decisions**: D264, D266

#### Scenario: The owner's global profile is not used

- **GIVEN** the owner's global OpenSpec profile is `core` and `openspec/profile.json` lists the twelve workflows
- **WHEN** `npm run openspec:regen` runs
- **THEN** twelve skills are written for each of the three clients and the owner's global OpenSpec config is unchanged

#### Scenario: A second run changes nothing

- **GIVEN** `npm run openspec:regen` has run
- **WHEN** it runs again
- **THEN** every generated file and `openspec/pin.json` are byte-identical to the first run

#### Scenario: Files that are not generated are left alone

- **GIVEN** the owner has an untracked Claude local settings file and an untracked plans folder under the OMP folder
- **WHEN** `npm run openspec:regen` runs
- **THEN** both are untouched

#### Scenario: A symlinked path runs the same script

- **GIVEN** `tests/tools/openspec/regen.mjs` is started through a symlink
- **WHEN** it runs
- **THEN** it regenerates the files as it does from its real path

### Requirement: The generated file set is committed

The repository SHALL commit `openspec/config.yaml` and the files that `openspec init` writes for the profile of all twelve workflows with delivery `both`: 36 SKILL.md files, 24 commands and `.agents/skills/.openspec-target`, 62 files with the config. Files that OpenSpec creates for the project itself (the specs folder and the archive folder of its changes) SHALL NOT be part of the generated set.

**Decisions**: D255, D260, D264, D268

#### Scenario: The count matches the pin

- **GIVEN** a clean `npm run openspec:regen`
- **WHEN** the paths listed in `openspec/pin.json` are counted
- **THEN** there are 62, namely 36 skills, 24 commands, the Codex target file and `openspec/config.yaml`

### Requirement: Every generated skill is internal

`regen` SHALL add `internal: true` to the `metadata` block of the frontmatter of all 36 generated SKILL.md files, so that `npx skills add` of this repository never offers an `openspec-*` skill to a user.

**Decisions**: D260, D266

#### Scenario: The flag is in every skill

- **GIVEN** a clean `npm run openspec:regen`
- **WHEN** the frontmatter of each generated SKILL.md is read
- **THEN** `metadata` holds `internal: true` in all 36

#### Scenario: The skills CLI hides the skills

- **GIVEN** the generated files are committed
- **WHEN** the pinned `skills add ./ --list` runs in the repository
- **THEN** it offers the repository's own skill and no `openspec-*` skill

### Requirement: The archive paths call the guarded script and sync refuses

`regen` SHALL rewrite the body of the `archive` and `bulk-archive` skills and commands so that they archive only by `node tests/tools/openspec/cli.mjs archive <change>` and forbid `openspec archive`, `--skip-specs`, `--no-validate`, `mv` of a change folder, `/opsx:sync` and hand edits of the main specs. The frontmatter of every file, `generatedBy` included, SHALL stay as OpenSpec wrote it.

**Decisions**: D266, D268

#### Scenario: Archive calls the script

- **GIVEN** the generated `openspec-archive-change` skill
- **WHEN** an agent reads its steps
- **THEN** the only archive step is `node tests/tools/openspec/cli.mjs archive "<name>"`, and the generated `mv` of the change folder and the inline sync are gone

#### Scenario: Sync refuses

- **GIVEN** the generated `openspec-sync-specs` skill or the `sync` command
- **WHEN** an agent follows it
- **THEN** it tells the user that main specs change only by archive and makes no change

#### Scenario: Onboard does not archive around the script

- **GIVEN** the generated `openspec-onboard` skill
- **WHEN** it reaches its archive step
- **THEN** the step runs the guarded script and not `openspec archive "<name>" --yes`

### Requirement: Regeneration also patches sync and onboard and removes stale files

`regen` SHALL rewrite the `sync` skills and commands to refuse with the sentence "main specs change only by archive", SHALL change the archive step of the `onboard` skills and commands to call the guarded script, and SHALL delete a file that the previous `openspec/pin.json` listed and that OpenSpec no longer generates.

**Decisions**: D266, D268

#### Scenario: A workflow that is dropped from the profile leaves no file

- **GIVEN** a committed `openspec/pin.json` that lists the `sync` skills
- **WHEN** `openspec/profile.json` drops `sync` and `regen` runs
- **THEN** the `sync` files are deleted and no longer listed in `openspec/pin.json`

### Requirement: pin.json records the versions and the digests

`openspec/pin.json` SHALL hold the OpenSpec version, the `skills` version, `generatedBy` and the sha256 of every generated file after `regen`, with the paths in sorted order. `regen` SHALL take the OpenSpec version from the binary it ran and keep the `skills` version of the existing pin. The size check SHALL skip exactly the paths listed in `openspec/pin.json` and print them with the other exempt entries.

**Decisions**: D261, D266

#### Scenario: A digest is the digest of the committed bytes

- **GIVEN** a clean `npm run openspec:regen`
- **WHEN** the sha256 of a generated file is compared with its entry in `openspec/pin.json`
- **THEN** they are equal

#### Scenario: Long generated files are exempt from the size check

- **GIVEN** a generated file that is longer than 300 lines, such as the `onboard` skill
- **WHEN** the size check runs
- **THEN** it skips the file because `openspec/pin.json` lists it, and it prints the file among the exempt entries

### Requirement: The pin guard fails on any drift of the generated files

The `pin` guard SHALL fail when `openspec --version`, the `generatedBy` of a generated SKILL.md or the sha256 of a pinned file differs from `openspec/pin.json` or the file is missing, when a generated SKILL.md has no `internal: true`, and when a fresh regeneration in a temporary directory differs from the committed files. A missing binary SHALL fail and never skip.

**Decisions**: D261, D266

#### Scenario: openspec update by hand is caught

- **GIVEN** the owner has run `openspec update`, which rewrites the archive skill without the patch
- **WHEN** the `pin` guard runs
- **THEN** it fails and names the file that differs from a fresh regeneration

#### Scenario: A hand edit is caught

- **GIVEN** a generated file has been edited by hand
- **WHEN** the `pin` guard runs
- **THEN** it fails with the path whose sha256 differs from `openspec/pin.json`

#### Scenario: A skill without the flag is caught

- **GIVEN** a generated SKILL.md whose `internal: true` was removed and whose digest was refreshed
- **WHEN** the `pin` guard runs
- **THEN** it fails and names the skill

#### Scenario: A missing binary fails

- **GIVEN** the pinned OpenSpec binary is not installed
- **WHEN** the `pin` guard runs
- **THEN** it fails and does not skip

### Requirement: The pin guard also compares the file lists

The `pin` guard SHALL also fail when a fresh regeneration lists a path that `openspec/pin.json` does not, or `openspec/pin.json` lists a path that regeneration no longer produces.

**Decisions**: D261, D266

#### Scenario: An unlisted generated file is caught

- **GIVEN** a regeneration that produces a file that `openspec/pin.json` does not list
- **WHEN** the `pin` guard runs
- **THEN** it fails and names the path

### Requirement: The validate guard runs OpenSpec's own validation

The `validate` guard SHALL run `openspec validate --all --strict --json` in the repository and read its report. It SHALL fail when the command exits non-zero, when an item of the report is invalid, when the report cannot be read and when it holds no item, and SHALL print the invalid items or the tail of the output. It SHALL fail before running when the binary is missing or its version differs from the one in `openspec/pin.json`.

**Decisions**: D261

#### Scenario: A failing validation fails the guard

- **GIVEN** a spec that `openspec validate --all --strict --json` rejects
- **WHEN** the `validate` guard runs
- **THEN** it fails and names the invalid item and its issue

#### Scenario: A tree with nothing to validate fails

- **GIVEN** a tree whose `openspec/` holds no change and no spec, so that the command exits 0 and reports no item
- **WHEN** the `validate` guard runs
- **THEN** it fails and says that it validated no item

#### Scenario: A binary of another version fails

- **GIVEN** the installed OpenSpec is not the pinned version
- **WHEN** the `validate` guard runs
- **THEN** it fails with both versions and does not run `validate`

### Requirement: OpenSpec and skills run from the lock-installed copy

`regen`, `archive` and the guards `pin`, `validate` and `skills-exclusion` SHALL run `<state>/tools/<tool>/node_modules/.bin/<tool>` and never a copy that `PATH` finds. `<state>` is the state folder of the repository, or the absolute path in `GATE_STATE_DIR` when that is set, as `npm run check` sets it for its export. A missing copy SHALL fail the script or guard that needs it with a message that names the file and `npm run dev:bootstrap`; the other guards still run.

**Decisions**: D261, D456

#### Scenario: A copy on PATH is not used

- **GIVEN** an `openspec` first on `PATH` that prints the pinned version, and no copy in the state folder
- **WHEN** the `validate` guard runs
- **THEN** it fails with a message that names `npm run dev:bootstrap`, and the copy on `PATH` is not run

#### Scenario: A missing copy fails the guards that need it and no other

- **GIVEN** a state folder with no `openspec` copy
- **WHEN** `npm run openspec:check` runs
- **THEN** `pin` and `validate` fail with that message and the other six guards still report

#### Scenario: The state folder comes from the environment inside the check

- **GIVEN** an exported tree that has no git origin and an absolute `GATE_STATE_DIR`
- **WHEN** `npm run openspec:check` runs there
- **THEN** it takes the copies from that folder

### Requirement: The skills-exclusion guard proves that no OpenSpec skill is offered

The `skills-exclusion` guard SHALL run the locked `skills add ./ --list` in the repository and fail when it offers any `openspec-*` skill or does not offer the repository's own skill, so that an empty list fails. It needs the network, so it SHALL run in `check:matrix` and in the release run and not in `check`.

**Decisions**: D260, D282

#### Scenario: A leaked skill fails

- **GIVEN** a generated skill without `internal: true`
- **WHEN** the `skills-exclusion` guard runs
- **THEN** it fails and names the `openspec-*` skill that the list offers

#### Scenario: An empty list fails

- **GIVEN** a `skills` listing that offers nothing
- **WHEN** the `skills-exclusion` guard runs
- **THEN** it fails because the repository's own skill is not offered

### Requirement: The skills-exclusion guard checks the skills version

The `skills-exclusion` guard SHALL fail when the `skills` version differs from the one in `openspec/pin.json`, and when the repository ships no skill of its own under `plugins/*/skills/*/SKILL.md`.

**Decisions**: D260, D282

#### Scenario: A skills binary of another version fails

- **GIVEN** the installed `skills` is not the pinned version
- **WHEN** the `skills-exclusion` guard runs
- **THEN** it fails with both versions and does not list

### Requirement: The gitignore tracks the generated paths and nothing else under `.claude/`

`.gitignore` SHALL ignore `.claude/*` and re-include only `.claude/skills/openspec-*/` and `.claude/commands/opsx/`, so that the generated files are tracked while the Claude local settings file and every other path under `.claude/` stay ignored. A test with `git check-ignore` SHALL prove both, and that every path in `openspec/pin.json` is tracked.

**Decisions**: D256, D260

#### Scenario: Generated paths are tracked

- **GIVEN** the `.gitignore` of the repository
- **WHEN** `git check-ignore` is run on a path of `openspec/pin.json`
- **THEN** it does not report the path as ignored

#### Scenario: The owner's local files stay ignored

- **GIVEN** the `.gitignore` of the repository
- **WHEN** `git check-ignore` is run on the Claude local settings file and on `.claude/skills/<own-skill>/SKILL.md`
- **THEN** both are reported as ignored
