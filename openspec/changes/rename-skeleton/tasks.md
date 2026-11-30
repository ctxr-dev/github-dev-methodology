## 1. Move the plugin

- [ ] 1.1 Move the v1 plugin folder to `plugins/calmer/` and the skill folder to `plugins/calmer/skills/calmer/`.
- [ ] 1.2 Rename the manifests and `package.json` under `plugins/calmer/` to the name `calmer`; do not edit the marketplace files.
- [ ] 1.3 Remove the v1 tests.

## 2. Create the skeleton

- [ ] 2.1 Create the scripts folders for core, providers, clients and commands, and the assets subfolders of the layout; make no `codex/skills/` folder, because the Codex thin skills go into the one `plugins/calmer/skills/` folder.
- [ ] 2.2 Check the plugin name with `claude plugin validate --strict`.

## 3. Check

- [ ] 3.1 Run the repo-rules and import-rule tests.
- [ ] 3.2 Run the search for the v1 names and confirm that it hits only its allowlist.
