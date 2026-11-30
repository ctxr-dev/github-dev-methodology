# Working with OpenSpec in this repository

This repository uses OpenSpec 1.14.1. The specs in `openspec/specs/` describe what is built. Every change goes through a change folder in `openspec/changes/<id>/`.

## The flow

1. Pick the change that owns the work. `openspec/ownership/<id>.json` lists its capabilities, the paths it may edit, its wave and the changes it needs first.
2. Work on a branch named `<type>/<id>`, for example `feat/authority-core`. Edit only the paths that the ownership file lists.
3. Write the code and its tests. Tick the tasks in `openspec/changes/<id>/tasks.md`.
4. Run `npm test` and `npm run check`. `check` runs the tests, the OpenSpec guards and the other gate steps, and writes the evidence record for the tree.
5. Push. The pre-push hook refuses a tree that no record covers.
6. Merge with `npm run merge -- <pr>`. A pull request that touches the owner-merge list is merged by the owner.
7. Archive the change on its own pull request with `npm run openspec -- archive <id>`, then commit `openspec/`.

## Commands

|Command|What it does|
|---|---|
|`npm run openspec:check`|Runs every tree guard: `delta-lint`, `disjoint`, `refs`, `ledger`, `receipts`, `fingerprint`, `validate` and `pin`.|
|`npm run openspec -- guard prefix --base <ref>`|Checks that the branch edits only its change's paths.|
|`npm run openspec -- archive <id>`|The only way to archive. It runs the guards, archives, re-reads the specs and writes the receipt.|
|`npm run openspec -- base <id>`|Writes `base.json` for a change that modifies, removes or renames a requirement.|
|`npm run openspec:regen`|Regenerates the OpenSpec skills and commands from `openspec/profile.json` and applies the patches.|

## Rules

- Never run `openspec archive` or `openspec update` by hand, never move a change folder, and never use `/opsx:sync`.
- A requirement has a `**Decisions**:` line that cites the ledger in `docs/decisions/`, and every scenario has GIVEN, WHEN and THEN lines.
- Write no text outside the requirement blocks of a delta: OpenSpec drops it at archive time.
- A path in backticks must exist when the change is archived. Write paths outside the repository as plain text.
