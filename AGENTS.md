# AGENTS.md

This repository is **Calmer**: one plugin for Claude Code, OpenAI Codex CLI and OMP. It holds a skill, a zero-dependency CLI (`calmer`), and the hooks and the OMP extension that guard merges and other actions. This file is for agents working on this repository. To use Calmer in another repo, read [README.md](README.md).

## Layout

```
.claude-plugin/marketplace.json         Claude Code and OMP catalog (npx skills reads it too)
.agents/plugins/marketplace.json        Codex catalog
plugins/calmer/
  .claude-plugin/plugin.json            Claude Code manifest
  .codex-plugin/plugin.json             Codex manifest
  package.json                          OMP extension manifest
  hooks/hooks.json, codex-hooks.json    Claude Code and Codex hooks
  omp/                                  OMP extension and its handlers
  commands/                             command files of the plugin
  skills/calmer/
    SKILL.md                            entry point for agents that use Calmer
    references/                         topic docs
    scripts/calmer.mjs                  dispatcher
    scripts/commands/                   one module per command
    scripts/core/                       shared modules
    scripts/clients/, providers/        client adapters and GitHub providers
    assets/                             contracts, registry, profiles, sinks and guard data
tests/                                  node:test files and fixtures
tests/tools/openspec/                   OpenSpec guards, archive script, regen and the dispatcher cli.mjs
tests/tools/gate/                       the local gate: check, record, merge, merge-ready, pre-push, check:outside, check:matrix
e2e/, evals/                            end-to-end scenarios, client proofs, live runs and evals
openspec/                               specs, changes, ownership, receipts and the pinned generated files
docs/decisions.md, docs/decisions/      the decision ledger
.github/workflows/                      release.yml (on a v* tag) and publish.yml (by hand); nothing runs on a pull request
```

The dispatcher maps a group and a command (for example `pr watch`) to `commands/pr-watch.mjs` by file name, and the single-word commands `init` and `doctor` to `commands/init.mjs` and `commands/doctor.mjs`. To add a command, add one file that exports `async function run(args, ctx)` and returns an exit code. There is no registry to edit.

## Conventions

- All repo content is in English. Docs use plain, simple English.
- Zero npm dependencies. Node 22.22.3 or newer, ESM (`.mjs`), `node:` built-ins only.
- No code comments. Use clear names and small functions.
- No source file over 300 lines. Split into `lib` modules.
- TDD: write the failing test first. Tests use `node:test` and `node:assert/strict`. No test touches the network or real GitHub: inject a fake runner. A test that needs a home or state folder makes a temp directory and never uses the real one.
- Conventional commits. Work on a branch, open a PR, never commit to `main`. Merging follows the rules of "OpenSpec and the local gate" below.

## Version invariant

These must carry the same version: root `package.json`, `plugins/calmer/package.json`, both plugin manifests, and `metadata.version` in `SKILL.md`. Neither marketplace file has a `version` key. `npm run validate:release` enforces this.

## Adding or changing a configuration key

Configuration keys are defined by the registry: `plugins/calmer/skills/calmer/scripts/core/registry/`, `plugins/calmer/skills/calmer/scripts/core/config/` and `plugins/calmer/skills/calmer/assets/registry/`. `openspec/ownership/config-registry.json` lists every path that a key change may touch.

## OpenSpec and the local gate

- Every change to this repository goes through an OpenSpec change in `openspec/changes/<id>/`. The plan is frozen; the specs are the source of truth. See [docs/dev/openspec.md](docs/dev/openspec.md).
- A change archives only through `npm run openspec -- archive <id>`. Never run `openspec archive` by hand, never move a change folder, and never use `/opsx:sync`. Only the archive script writes `openspec/receipts/`.
- Generated OpenSpec files are regenerated only by `npm run openspec:regen`, never by `openspec update`.
- Decisions live only in `docs/decisions/*.md` (index: [docs/decisions.md](docs/decisions.md)). A requirement cites them on a `**Decisions**:` line. A new decision takes the next free D number.
- A branch is named `<type>/<change-id>` and edits only the path prefixes of `openspec/ownership/<change-id>.json`.
- No reviewer is requested on GitHub and no CI run is triggered for this repository's pull requests. Validation is local: `npm run check` writes the evidence record and the pre-push hook refuses a tree that no record covers.
- The agent merges a pull request only with `npm run merge -- <pr>`, never with a raw `gh pr merge`. A pull request that touches the owner-merge list (`openspec/ownership/_lists.json`) is merged by the owner. Run `npm run merge -- <pr>` from a checkout of the base branch, not from the pull request's own branch: a branch that edits the launcher closure (`tests/tools/gate/` `merge`, `pre-push`, `base-tooling`, `cli`, `errors`, `fingerprint`, `git`, `gated-refs`, `push-lines`, `.githooks/pre-push` or the `merge` script) can approve itself.
- Development uses the packed copy (`npm run dev:bootstrap`, run by the owner in a terminal), never the tree under change.

## Before every PR

```sh
npm test && npm run check
```

Update [CHANGELOG.md](CHANGELOG.md) for any user-visible change. A release is a tag `v<version>`; the release workflow fails unless the tag equals the version invariant.
