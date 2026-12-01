# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.0] - 2026-12-01

### Changed

- **Breaking: the project is now Calmer.** The plugin is `calmer@calmer`, the npm package is `@ctxr/calmer`, the command is `calmer` and the repository is `ctxr-dev/calmer`. The old plugin `github-dev-methodology@gdm`, its marketplace `gdm` and its command `gdm` are gone. Calmer does not read the old settings, so run `calmer init` to answer the setup questions again.
- **Breaking: install from the tag.** Every client installs the plugin from the GitHub tag `v2.0.0`, so that the plugin and the npm package run the same code. Codex sets `auto_update = false` and a pinned `ref`, and OMP uses the object-form pin that names the tag. An update is a step that you take: add the marketplace again at the new tag.
- **Breaking: where Calmer keeps its files.** Calmer keeps its files in `~/.calmer` and one line in `~/.calmer.configured`. The old home `~/.github-dev-methodology`, the folder `.github-dev-methodology/` in a repository and the marked block in `AGENTS.md` are not used any more. Calmer writes nothing into your repositories, except the issue templates after your explicit yes. The README lists every place where Calmer writes.
- **Breaking: working copies.** Each task gets its own working copy under your Calmer home. You start it with `calmer work`, list it with `calmer worktrees list` and remove it with `calmer cleanup`. Calmer keeps a lease for each working copy, so one agent does not take the task of another.
- **Breaking: merging.** The merge authority setting (`human`, `scoped` and `autonomous`) and the command `gdm pr can-merge` are replaced by locks. A lock reads what your agent is about to do, and it allows the action, asks you or refuses it. `calmer merge` is the guarded merge command. The README states what the locks cannot stop.

### Added

- `calmer init` asks the setup questions in layers: your defaults, your organization and your project.
- `calmer doctor` checks the install, the hooks and the locks of each client, and `calmer status` shows where the work stands.
- `calmer pr round` sends a round of review replies.
- Secret masking: Calmer masks secrets in tool results before the model reads them on Claude Code and OMP. Codex masks no result, and the README says so.
- `calmer contribute start` and `calmer contribute send` help you report a problem in Calmer itself, or send a fix. Nothing is sent without your yes.

### Removed

- The command `gdm` and every command of it, the v1 settings in `.github-dev-methodology/config.json` and the hooks of v1.

### Upgrading from v1

Install v2 first and run `calmer doctor`. Then remove v1, so that no repository is ever left without a guard.

1. Remove the old plugin from each client, in your own terminal:

   ```bash
   claude plugin uninstall github-dev-methodology@gdm
   claude plugin marketplace remove gdm
   codex plugin remove github-dev-methodology@gdm
   codex plugin marketplace remove gdm
   omp plugin uninstall github-dev-methodology@gdm
   omp plugin marketplace remove gdm
   ```

2. In each repository that used v1, delete the folder `.github-dev-methodology/` and the block between `<!-- gdm:start -->` and `<!-- gdm:end -->` in `AGENTS.md`, then run `calmer init`.
3. Take over a working copy that v1 made with `calmer adopt`. Delete the old home `~/.github-dev-methodology` only when no working copy is left in it.

## [1.0.1] - 2026-11-21

### Fixed

- `gdm worktrees prune` no longer removes worktrees that belong to other agents or other projects, and never touches client-managed worktrees (`<repo>/.claude/worktrees`, `~/.codex/worktrees`, `~/.omp/wt`). It now needs explicit targets or `--all-merged`.

### Added

- Worktree lease: `gdm worktrees add` records the owner under `~/.github-dev-methodology/state/` and takes a `git worktree lock` with the reason `gdm: owner=<owner> created=<iso>`. New flag `--owner`.
- `gdm worktrees release [<path|branch>]` drops the lease and never unlocks a lock held by another tool.
- `gdm worktrees prune --all-merged` for owner cleanup. It considers only released, gdm-owned worktrees inside the worktree root.
- `gdm worktrees prune` deletes the owner record and empty parent directories after a removal.
- `gdm worktrees census` reports `owner`, `lock`, `lock_age_seconds` and the `gdm-owned` flag.

## [1.0.0] - 2026-11-21

### Changed

- **Breaking: plugin layout.** The repo is now one plugin, `github-dev-methodology@gdm`, published to Claude Code, OpenAI Codex CLI and OMP. Skills install through each client's plugin system. `npx skills add` stays as a skill-only fallback. The v0 install, a git clone under `.agents/ctxr-dev/github-dev-methodology/`, is gone. Topic docs moved to `skills/github-dev-methodology/references/`, and the entry point is now `SKILL.md`.
- **Breaking: config format and location.** Settings are JSON, schema version 1, in `<repo>/.github-dev-methodology/config.json`, with gitignored personal overrides in `config.local.json`. The v0 markdown config is replaced. Convert it with `gdm config migrate`.
- **Breaking: worktree location.** Branch worktrees live under `~/.github-dev-methodology/worktrees/<host>/<owner>/<repo>/<branch>`, not next to the repo or inside it.
- The PR loop, issue schema, label taxonomy, plan-to-issues, cold start, agents orchestration and the other topic docs were rewritten around `gdm` commands and native GitHub metadata (sub-issues, issue dependencies, issue types, issue fields).
- A repo now carries only `.github-dev-methodology/` and one marked block in `AGENTS.md`.

### Added

- `gdm`, a zero-dependency Node CLI: `pr watch`, `pr request-reviews`, `pr threads`, `pr can-merge`, `validate tree`, `validate issues`, `validate labels`, `validate release`, `plan sync`, `worktrees add`, `worktrees census`, `worktrees prune`, `init`, `doctor`, `config get`, `config features`, `config migrate`, `hook session-start`, `hook pre-tool-use`.
- Merge authority (`human`, `scoped`, `autonomous`) with merge-guard hooks for Claude Code and Codex and an extension for OMP. New installs default to `human`.
- Lanes 0, 1 and 2 to pick the lightest workflow that fits the work.
- Feature flags `worktrees` and `stacked_prs` (15 flags in total), and `stacked_prs` support through `gh stack`.
- PR watch modes `foreground` and `wakeup`, CI-only mode, and a timeout for bot reviewers that never review.
- Session context injection for Claude Code and Codex, and an always-on rule for OMP.
- Tests on `node:test`, CI on Node 20 and 22, and tagged releases.

### Removed

- All v0 Node scripts and their npm dependencies, replaced by `gdm`.
- The v0 markdown config template, replaced by `assets/config.template.json` and `assets/config.schema.json`.
- The config keys `default_reviewer`, `default_dev_loop_mode`, `pr_loop_wait_for` and `polling_paradigm`.

### Fixed

- `pr watch` waits up to `review.max_hours` by default. The v0 script did not wait.
- Tree validation reads all pages of sub-issues, counts depth correctly, and fails on depth, orphans, cycles and parent and child asymmetry.

[Unreleased]: https://github.com/ctxr-dev/calmer/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/ctxr-dev/calmer/releases/tag/v2.0.0
[1.0.1]: https://github.com/ctxr-dev/github-dev-methodology/releases/tag/v1.0.1
[1.0.0]: https://github.com/ctxr-dev/github-dev-methodology/releases/tag/v1.0.0
