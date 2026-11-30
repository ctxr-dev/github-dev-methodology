## Purpose

After v2 is installed and doctor is green, the v1 plugin, home, consumer files, branches and worktrees are removed by a fixed procedure, and a residue audit with an allowlist proves that the result is clean and aligned with v2.

## ADDED Requirements

### Requirement: The cleanup looks for the v1 names

The cleanup SHALL treat as v1 residue the plugin `github-dev-methodology@gdm` with its marketplace `gdm`, the home `~/.github-dev-methodology`, and the repo block markers `gdm:start` and `gdm:end` in consumer repos. The residue inventory is read against these names only.

**Decisions**: D007, D219

#### Scenario: A v1 name is found
- **GIVEN** a consumer file holding `gdm:start`
- **WHEN** the residue audit runs
- **THEN** the hit is listed as residue unless it is allowlisted

### Requirement: Cleanup starts only after v2 is installed and doctor is green

Nothing of the cleanup SHALL start before `calmer doctor` is green on all three clients and both consumer repos are initialised, so that no repo is ever left without a guard. The order is: rename and tag, publish, the owner installs v2 with `doctor` green, and only then the agent uninstalls v1, opens the cleanup PRs and merges them itself under the v2 locks.

**Decisions**: D203, D219, D294

#### Scenario: Doctor is red on a client
- **GIVEN** `calmer doctor` red on Codex
- **WHEN** a cleanup step is about to start
- **THEN** no cleanup step starts

### Requirement: The old plugin is uninstalled in Claude Code and Codex by hand

The old plugin SHALL be uninstalled in Claude Code and Codex with each client's own commands, with before and after snapshots, because Calmer has no uninstall command: `claude plugin uninstall github-dev-methodology@gdm` then `claude plugin marketplace remove gdm`, and `codex plugin remove github-dev-methodology@gdm` then `codex plugin marketplace remove gdm`. Each is a client lifecycle command, so the v2 hook asks the owner; from a Codex session it denies and the owner runs it in a terminal.

**Decisions**: D007, D203

#### Scenario: A Codex session runs the uninstall
- **GIVEN** the agent types the Codex uninstall command
- **WHEN** the v2 hook sees it
- **THEN** it denies and the owner runs the command in a terminal

### Requirement: Claude Code and Codex hold no trace of the old plugin

After the uninstall no entry for `github-dev-methodology@gdm` or `gdm` SHALL remain in Claude's `installed_plugins.json`, `known_marketplaces.json` and `settings.json` (`enabledPlugins`, `extraKnownMarketplaces`) or in Codex's `config.toml` (blocks `[marketplaces.gdm]` and `[plugins."github-dev-methodology@gdm"]`), and the cache and marketplace folders named `gdm` of both clients SHALL be absent. Leftover cache folders are removed only when no live `.in_use` pid exists.

**Decisions**: D007, D219

#### Scenario: A cache folder is still in use
- **GIVEN** a `gdm` cache folder with a live `.in_use` pid
- **WHEN** the agent cleans leftovers
- **THEN** it leaves that folder and reports it

### Requirement: The old plugin is removed from OMP at the first v2 self-install

At the first v2 install into OMP the v1 plugin SHALL be removed from OMP only, with snapshots before and after: `omp plugin uninstall github-dev-methodology@gdm`, `omp plugin marketplace remove gdm`, then a restart of the OMP sessions. No entry for `gdm` SHALL remain in `marketplaces.json`, `installed_plugins.json` or `omp-plugins.lock.json`, no link in `plugins/node_modules`, and no `gdm` cache folder; the sweep re-checks it.

**Decisions**: D290, D294

#### Scenario: v1 stays in OMP
- **GIVEN** OMP still lists `github-dev-methodology@gdm`
- **WHEN** the sweep runs
- **THEN** the entry is reported as unexpected

### Requirement: Snapshots hold no credential

A snapshot SHALL be a file list, hashes and non-credential config (plugin and marketplace lists, cache paths, `config.toml` keys other than auth) in a `0700` directory under `/tmp`, made by a throwaway script, with no auth file copied, and deleted after the diff. The byte-exact restore copy of an untracked file that a step edits in place SHALL be mode 0600, never printed, kept until the owner closes the release and never rewritten by the masker.

**Decisions**: D219, D300

#### Scenario: A snapshot is taken
- **GIVEN** a client folder that holds an auth file
- **WHEN** the snapshot script runs
- **THEN** no auth file is copied and the folder is `0700`

### Requirement: The old home is deleted only after a safe worktree check

Before `~/.github-dev-methodology` is deleted the agent SHALL list the legacy worktrees per parent repo and every folder under its `worktrees` that no git registry knows (orphans), report the dirty ones and orphans and ask, and run `git worktree remove` without `-f`, then `git worktree prune`, in each parent repo. The folder is deleted from outside it only when every orphan is resolved. A v1 worktree of this repository was adopted with `calmer adopt` and is not removed here.

**Decisions**: D007, D219, D289

#### Scenario: An orphan folder is found
- **GIVEN** a folder under `worktrees` that no git registry knows
- **WHEN** the agent checks the old home
- **THEN** the old home is kept and the orphan is reported to the owner

### Requirement: Consumer cleanup is one PR per repo, merged by the agent under the locks

Tracked files of TradingTune and of the ctxr-dev umbrella SHALL change by one PR per repo, which the agent merges itself under the repo locks through `calmer merge` and the hook. With the default `ask` the owner sees one native question per merge and one per pull request step. The PR removes every trace of v1 (folder, AGENTS.md block, lane notes, rules, gitignore lines).

**Decisions**: D008, D219, D294

#### Scenario: The agent merges a cleanup PR
- **GIVEN** a cleanup PR for TradingTune
- **WHEN** the agent runs `calmer merge`
- **THEN** the hook asks the owner once and the merge runs only after the answer

### Requirement: TradingTune: folder, block and lane notes

The TradingTune PR SHALL delete the `.github-dev-methodology` folder (T1), remove the AGENTS.md block between `gdm:start` and `gdm:end` and its heading if nothing else stays under it (T2), and delete the two lane-note bullets in v1 terms while keeping the other three project rules under a neutral heading (T3). A fresh clone has no folder, no marker and no v1 term in AGENTS.md.

**Decisions**: D008, D219

#### Scenario: A lane note uses v1 terms
- **GIVEN** a lane-note bullet that names `copilot_review`
- **WHEN** the PR is prepared
- **THEN** the bullet is deleted and the project rules stay under a neutral heading

### Requirement: TradingTune: rules, readme links and gitignore lines

The TradingTune PR SHALL rewrite the worktree-cleanup rule for `calmer work`, `calmer worktrees list` and `calmer cleanup` while the owner's `-D` rule stays (T4), rewrite or remove the v1 links of .agents/README.md, the planning-methodology rule and the projects-watchdog skill (T5), and remove the gitignore lines `/worktrees/` and `.worktrees` after the last legacy worktree is gone (T7); until then they stay.

**Decisions**: D219, D289

#### Scenario: A legacy worktree remains
- **GIVEN** a TradingTune worktree that still uses `.worktrees/`
- **WHEN** the PR is prepared
- **THEN** the two gitignore lines stay

### Requirement: ctxr-dev: folder, block and readme bullet

The ctxr-dev PR SHALL delete the `.github-dev-methodology` folder (U1), remove the "## Methodologies" heading and the `gdm` block from AGENTS.md (U2), and rewrite for Calmer or remove the methodology bullet and its v1 URL in .agents/README.md (U3). A fresh clone has no folder, no marker and no v1 URL.

**Decisions**: D008, D219

#### Scenario: The ctxr-dev PR is merged
- **GIVEN** a fresh clone of the umbrella
- **WHEN** the sweep runs on it
- **THEN** it finds no folder, no marker and no v1 URL

### Requirement: Untracked local files are edited in place with the originals kept

The untracked local files of ctxr-dev (the three command pages under .agents/commands and the plan-drift-sync workflow script under .agents/workflows) SHALL be edited in place after the originals are copied into the snapshot folder, and the owner sees the diff first. Each v1 link points to the Calmer page that replaces it, and a recipe with no Calmer page becomes a call to the Calmer command.

**Decisions**: D008, D219

#### Scenario: An edit of an untracked file is made
- **GIVEN** a command page with about 35 v1 links
- **WHEN** the agent edits it
- **THEN** the original is in the snapshot folder and the owner saw the diff first

### Requirement: Nested repos and dated plan records are left alone

The agent SHALL never touch the nested repos (TradingTune: landing, browser-plugin, brand, backend, tradingview, outreach; ctxr-dev: common-dev-principles, omp-perfect-coder, start and this repository); their stale references stay and are listed for the owner (T10, U7). The dated plan records T6 and U5 are left and allowlisted with the reason.

**Decisions**: D219

#### Scenario: A nested repo mentions the old name
- **GIVEN** a nested repo with a v1 mention
- **WHEN** the cleanup runs
- **THEN** the file is not changed and the hit is allowlisted and listed

### Requirement: Not v1 residue is kept

The agent SHALL keep the ctxr-dev gitignore line for `.claude/memory/*.local.md` and the IDE mapping of the nested repo folder (U6) and SHALL change no branch of ctxr-dev, because none is related to v1 (U8). Neither is cleaned.

**Decisions**: D219

#### Scenario: A kept line is read
- **GIVEN** the `.claude/memory/*.local.md` gitignore line
- **WHEN** the cleanup runs
- **THEN** the line stays and the row reads none to clean

### Requirement: Old local branches are proven finished and the owner deletes them

The user's git guard blocks `git branch -D` and the agent SHALL never work around it. For a branch whose squash-merged PR makes `git branch -d` refuse (R1: `feat/v1-plugin`) the agent SHALL prove it finished (PR merged, tip equal to the PR's head sha, no worktree) and give the owner the exact command to run.

**Decisions**: D219

#### Scenario: A squash-merged branch remains
- **GIVEN** `feat/v1-plugin` whose tip equals the head of merged PR #8
- **WHEN** the agent cleans branches
- **THEN** it hands the owner the exact `git branch -D` command and runs nothing itself

### Requirement: Remote branches of merged PRs are deleted through the API

The agent SHALL delete remote branches of merged PRs (R2, T8: `chore/gdm-v1`, `docs/gdm-safe-prune`, each cleanup PR's branch and the v2 branches) through `gh api -X DELETE repos/<owner>/<repo>/git/refs/heads/<branch>` after a merged-PR check, and the v2 hook asks for each. Stale remote-tracking refs SHALL be cleared with `git fetch --prune`.

**Decisions**: D219

#### Scenario: A merged PR's branch is on the remote
- **GIVEN** the remote branch `chore/gdm-v1` of merged PR #28
- **WHEN** the agent deletes it
- **THEN** the merged-PR check runs first and the hook asks once for it

### Requirement: Legacy consumer worktrees are removed only when clean and merged

A legacy worktree of a consumer repository SHALL be removed only when it is clean and its PR is merged (`git worktree remove` without `-f`, then `git branch -d`). All others stay and go on the owner's list (T9): the six with open PRs, `batch-finish` with no PR and the one detached at a release tag.

**Decisions**: D219, D289

#### Scenario: A worktree has an open PR
- **GIVEN** a clean worktree with an open PR
- **WHEN** the agent cleans worktrees
- **THEN** it stays and is on the owner's list

### Requirement: Files that belong to the owner are left

The `~/.zshrc` comment on line 144, the `gh` extension `stack` and the local folder rename SHALL stay with the owner (M5, owner step 11). Each is allowlisted, or removed only on the owner's word.

**Decisions**: D219

#### Scenario: The extension is installed
- **GIVEN** the `gh` extension `stack` v0.3.0
- **WHEN** the cleanup runs
- **THEN** it stays and is allowlisted

### Requirement: Session records are excluded from the sweep

The agent SHALL never touch the records of past sessions (`~/.claude/history.jsonl`, `~/.claude/backups`, `~/.omp/agent/terminal-sessions`, the Copilot project-context files of ctxr-dev and tmux resurrect files) and the sweep SHALL exclude them by name and list them (M6).

**Decisions**: D219

#### Scenario: A session log names the old plugin
- **GIVEN** `~/.claude/history.jsonl` holding the old name
- **WHEN** the sweep runs
- **THEN** the file is excluded by name and listed

### Requirement: Every inventory row ends in one of three outcomes

The agent SHALL re-read every row of the residue inventory at run time (the found column is a starting point, not a promise) and end each in one of three ways: cleaned, allowlisted (a dated record or a nested repo, with the reason) or an owner decision on record. The clean-means column is what the final check looks for.

**Decisions**: D219

#### Scenario: A row is neither cleaned nor allowlisted
- **GIVEN** a row with no outcome
- **WHEN** the final check runs
- **THEN** the audit is not called clean

### Requirement: The sweep output equals the allowlist

The sweep SHALL be one read-only search for `github-dev-methodology`, `.github-dev-methodology`, `gdm:start`, `gdm:end` and `gdm ` followed by a v1 command word, over both consumer repos (tracked and untracked files, nested repos and `node_modules` excluded), `~/.claude`, `~/.codex`, `~/.omp` and `~/.agents` (row M6 excluded). Its output MUST equal the allowlist file exactly: an unexpected hit fails and an allowlisted hit that is gone is reported, so the allowlist can only shrink.

**Decisions**: D219

#### Scenario: A hit is not on the allowlist
- **GIVEN** a new `gdm:start` hit
- **WHEN** the sweep runs
- **THEN** it fails

### Requirement: Git state holds only main, open-PR branches and the owner's work

After `git fetch --prune`, `git worktree list` and `git branch --list` in the three repos and `git ls-remote --heads` for `ctxr-dev/calmer`, `tradingtune/workspace` and `ctxr-dev/meshin-workspace` SHALL show only `main`, open-PR branches and the owner's own work.

**Decisions**: D219

#### Scenario: A merged branch remains on a remote
- **GIVEN** a remote branch of a merged PR
- **WHEN** the git-state check runs
- **THEN** it fails naming the branch

### Requirement: A fresh clone of each consumer holds nothing of v1

A new `git clone` of each consumer into `/tmp` SHALL have no `.github-dev-methodology` folder, no marker block and nothing from Calmer except `.github/ISSUE_TEMPLATE/*` if the owner said yes at init.

**Decisions**: D008, D219

#### Scenario: A fresh clone is inspected
- **GIVEN** a clone of TradingTune after its PR is merged
- **WHEN** the check runs
- **THEN** no folder and no marker block exist

### Requirement: The repos are aligned with v2

`calmer doctor` SHALL be green on the three clients; in each consumer `calmer config explain` SHALL show the repo activated with the owner's answers and `calmer status` SHALL run; each cleanup merge SHALL have been asked once under the owner's lock.

**Decisions**: D219, D294

#### Scenario: A consumer is checked
- **GIVEN** the TradingTune repo after cleanup
- **WHEN** `calmer config explain` runs
- **THEN** it shows the repo activated with the owner's answers

### Requirement: The owner closes the release with a yes on a record

A table of row, outcome and evidence SHALL go to the owner, who closes the release with a yes. A row that cannot be cleaned (the guard blocks it, the owner has not decided) SHALL be listed with the blocker, the release stays open and the result is never called clean.

**Decisions**: D219

#### Scenario: A row is blocked
- **GIVEN** a row that the guard blocks
- **WHEN** the record is written
- **THEN** the row is listed with its blocker and the release stays open

### Requirement: Cleanup failures roll back by snapshot or revert

`docs/dev/release.md` SHALL document these rollbacks. Uninstall residue: compare the before and after snapshots and remove by the listed paths. A wrong consumer cleanup PR: revert it, the old files stay in git history. A wrong in-place edit of an untracked file: restore the original from the snapshot folder, kept until the owner closes the release.

**Decisions**: D219

#### Scenario: An in-place edit is wrong
- **GIVEN** an edited command page that lost a link
- **WHEN** the owner asks for a restore
- **THEN** the original is restored from the snapshot folder
