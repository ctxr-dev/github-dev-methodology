## 1. Replace the plugin

- [x] 1.1 Delete the v1 plugin folder and create `plugins/calmer/` with the skill folder `plugins/calmer/skills/calmer/`; move nothing.
- [x] 1.2 Create the manifests and `package.json` under `plugins/calmer/` with the name `calmer`; do not edit the marketplace files.
- [x] 1.3 Remove the v1 tests.

## 2. Create the skeleton

- [x] 2.1 Create the scripts folders for core, providers, clients and commands, and the assets subfolders of the layout; make no `codex/skills/` folder, because the Codex thin skills go into the one `plugins/calmer/skills/` folder.
- [x] 2.2 Check the plugin name with `claude plugin validate --strict` on the plugin and on a scratch marketplace named `calmer`.

## 3. Check

- [x] 3.1 Run the repo-rules tests that exist on this base (`publish.test.mjs`, `v1-names.test.mjs`); the import rule and the size and comment rules are built and run by `core-seams` (its task 4.1).
- [x] 3.2 Run the search for the v1 names and confirm that it hits only its allowlist.
