## Context

The plan (section 2) gives one table of names, one home tree, one module layout and one table of what Calmer writes. Slice R is one mechanical agent: it moves directories and manifests and removes the v1 tests; it writes no behaviour.

## Decisions

- **One mechanical move.** The v1 plugin folder moves to `plugins/calmer/`, and the skill folder to `plugins/calmer/skills/calmer/`. The Codex thin skills `calmer-<cmd>` that `skill-surfaces` generates sit in the same `plugins/calmer/skills/` folder, because the Codex manifest takes one skills path (wave-0 fixture tests/fixtures/live/clients/item-07-codex.json); no `codex/skills/` folder is made. Manifests (`.claude-plugin`, `.codex-plugin`, `package.json`) take the name `calmer`. The plugin name is checked by `claude plugin validate --strict` in wave 1, which proves that the name is not reserved.
- **Names.** Brand Calmer; CLI `calmer` run as `node <skill-dir>/scripts/calmer.mjs` (no PATH shim; npm `bin` points at the same file); plugin and marketplace `calmer`; repository `ctxr-dev/calmer` (renamed at release); sandbox `ctxr-dev/calmer-e2e-sandbox`; npm `@ctxr/calmer`; domain `calmer.dev`.
- **Strings that a remote can see.** Lock reason `calmer key=<key>`; plan marker `<!-- plan=<plan_id>:<key> -->` (neutral); pins `refs/calmer/pruned/<branch>/<UTC>-<sha7>`; errors start `calmer:`.
- **Home.** `~/.calmer`, chosen once by `calmer init` in a terminal and read from the sentinel `~/.calmer.configured` afterwards, found through the account database and never through `$HOME`. The tree holds the global, org and repo layers, the lease chains, the worktrees, the clones and contributions, and the state files; a footprint test fails on a state file that the tree does not list. Development of this repository uses the same layout.
- **Module layout.** `core` never imports `providers` or `clients` (a test enforces it); only `bootstrap.mjs` and the dispatcher import all three. Commands, doctor checks and sinks are found by file name, so no registry is edited.
- **Allowlist.** After the rename a search for the v1 names (`github-dev-methodology`, `gdm`, `.github-dev-methodology`, `gdm:start`, `gdm:end`) hits only an allowlist.

## Risks

- A moved file that keeps an old import path fails only at run time; the import-rule and repo-rules tests run on the skeleton to catch it.
- The rename must not edit the marketplace files or the release steps; they belong to the `release` change.
