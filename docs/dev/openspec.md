# Working with OpenSpec in this repository

This repository uses OpenSpec 1.14.1. The specs in `openspec/specs/` describe what is built. Every change goes through a change folder in `openspec/changes/<id>/`.

## The flow

1. Pick the change that owns the work. `openspec/ownership/<id>.json` lists its capabilities, the paths it may edit, its wave and the changes it needs first.
2. Work on a branch named `<type>/<id>`, for example `feat/authority-core`. Edit only the paths that the ownership file lists.
3. Write the code and its tests. Tick the tasks in `openspec/changes/<id>/tasks.md`.
4. Run `npm test` and `npm run check`. `check` runs the tests, the OpenSpec guards and the other gate steps, and writes the evidence record for the tree.
5. Push. The pre-push hook refuses a tree that no record covers.
6. Merge with `npm run merge -- <pr>`, run from a checkout of the base branch, not from the pull request's own branch: a branch that edits the launcher closure (the nine launcher files under `tests/tools/gate/`, `.githooks/pre-push` or the `merge` script) can approve itself. A pull request that touches the owner-merge list is merged by the owner.
7. Archive the change on its own pull request with `npm run openspec -- archive <id>`, then commit `openspec/`.

## What the gate cannot stop

The gate guards against mistakes. It does not stop a person who works around it.

- The record guards against mistakes, not deliberate forging. `verify` and `node tests/tools/release/integrity.mjs --record` check every field that the tree gives back: the fingerprint of the tree and the digest of the gate files. A person who computes both can write a record by hand. `GATE_ACCOUNT_HOME` chooses where records are read.
- The pre-push hook runs on this machine only. `git push --no-verify` or a `core.hooksPath` override skips it for a person or a program. The Calmer hook denies an agent that tries either.
- The server rulesets guard `main` and the `v*` tags only; nothing on the server checks `feat/v2`, so a push there that skipped the hook is not refused. The release workflow re-checks the committed release record against the tagged tree.
- The gate prefixes name the files of `tests/helpers/fake-gh` that no feature change owns, because the ownership check allows one owner for a path. The handlers that a feature change owns are on the owner-merge list and under no gate prefix, so a change to one of them is merged by the owner and leaves the `gateDigest` where it was.

## Commands

|Command|What it does|
|---|---|
|`npm run openspec:check`|Runs the eight tree guards that `tests/tools/openspec/cli.mjs` lists: `delta-lint`, `disjoint`, `refs`, `ledger`, `receipts`, `fingerprint`, `validate` and `pin`. It fails on a listed guard that has no file and on a guard file that the list does not name.|
|`npm run openspec -- guard prefix --base <ref>`|Checks that the branch edits only its change's paths. It reads the generators from the base tip, so a generator that the branch adds widens nothing. An archive branch may also write its dated archive folder, its receipt and the main spec of each capability that the delta specs of its change name at the base tip, and no other main spec.|
|`npm run openspec -- guard skills-exclusion`|Checks that `npx skills add` offers no `openspec-*` skill. It needs the network, so `npm run check:matrix` runs it and `npm run check` does not.|
|`npm run openspec -- archive <id>`|The only way to archive. It runs the guards, archives, re-reads the specs, runs the strict validation of each merged spec and writes the receipt.|
|`npm run openspec -- base <id>`|Writes `base.json` for a change that modifies, removes or renames a requirement.|
|`npm run openspec:regen`|Regenerates the OpenSpec skills and commands from `openspec/profile.json` and applies the patches.|

## Tools

OpenSpec and `skills` run only from the copy that `npm run dev:bootstrap` installs from the lock folders `tests/tools/openspec/` and `tests/tools/skills/` into the state folder, never from a copy that `PATH` finds. A guard or script that needs a missing copy fails and names `npm run dev:bootstrap`.

## Rules

- Never run `openspec archive` or `openspec update` by hand, never move a change folder, and never use `/opsx:sync`.
- A requirement has a `**Decisions**:` line that cites the ledger in `docs/decisions/`, and every scenario has GIVEN, WHEN and THEN lines.
- Write no text outside the requirement blocks of a delta: OpenSpec drops it at archive time.
- A path in backticks must exist when the change is archived. Write paths outside the repository as plain text.
- A file name with no folder, such as `package.json`, is read as a file at the repository root. Give its folder, or write it as plain text when it names no file of the root.

## Where the repository differs from the plan

- The ownership loader is `tests/tools/openspec/lib/ownership.mjs`. The plan named tests/tools/openspec/ownership.mjs. The guards keep their shared modules in the `lib` folder.
- Besides the steps that the plan lists, `npm run check` runs `e2e:clients` and `e2e:live`, which the change `amend-gate-unavailable` added. A step that exits 3 is recorded as unavailable. A local run still passes, and a release record refuses it.
- The conversion check tests/tools/openspec/coverage.mjs ran once, during the conversion to OpenSpec. The tag `openspec-conversion` keeps it with its output. No guard replaces it.
- `npm run merge-ready -- <pr>` makes every check of `npm run merge -- <pr>` and stops before `gh pr merge`.
