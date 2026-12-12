# Release runbook

This is the order of a release, from the preparation of the release tree to the clean-up of the old version. A maintainer runs the steps. The owner does the steps that say so, and the owner's steps come last. Every check runs on the maintainer's own machine. Only two workflows run on GitHub, and they only read the evidence that the machine wrote.

## 1. Check the version and the package

Every change to the release tree is made in steps 1 to 3, before the first check runs. The record of step 4 covers the tree as it is when the checks run, so a change after that point voids it.

Bump the package version for every release that changes plugin files, because `omp plugin upgrade` keys on the version and sees no change under an unchanged one. The version in `package.json`, in the plugin `package.json`, in both plugin manifests and in the `ref` of the catalog (`v<version>`) must be the same. The two catalog entries carry no `version`. `calmer validate release` checks all of it.

The pattern data must be at most 60 days old at the tag. Run `npm run secrets:refresh` now when it is older.

Run `npm pack --dry-run`. The file list holds no tests, fixtures, evals or credential files, and it holds the pattern data under `assets/data/secrets` with its notices and manifest.

The install commands of the README and of the install pages name the tag of this release, and the docs guard fails when they name an older tag.

## 2. Review the security

Do the security review before the tag, not after, and before the checks, because a fix changes the tree. Run the local reviewer pass, then the OMP security review of the full repository with the `security_scan` device and the `security-reviewer` agents. Fix each finding, or record it with the owner as an accepted risk. Put the table of findings in the release pull request, and keep the full report outside the repository.

The token of your agent must be narrow, and the settings folder of your agent must be its own. The token lists the test repository and this repository with Contents and Pull requests read and write, and it has no Administration, Environments, Deployments, Workflows, Actions, Secrets or Variables permission. Your agent uses its own settings folder through `GH_CONFIG_DIR`, and `GH_TOKEN` and `GITHUB_TOKEN` stay unset.

## 3. Archive the changes and write the integrity list

Archive every change of every slice with a receipt, so that no change is left active. Then write the plugin integrity list, the file plugins/calmer/integrity.json, with `node tests/tools/release/integrity.mjs --integrity --write`, and commit both. Archiving moves files and the integrity list adds one, so both change the fingerprint of the tree. This is why they come before the checks. A slice pull request never writes the integrity list, because it describes a release.

The integrity list is a tripwire for accidents and partial updates, not a proof, because it sits in the folder that it describes. `calmer validate release` recomputes it, and it regenerates the exit table.

## 4. Check the release candidate and write the record

Run these checks on the committed tree of steps 1 to 3. Every check must be green. None may be skipped, and none may be reordered to make it pass. If a check fails and a fix changes any file, go back to step 1, 2 or 3 as the fix needs, and run every check again.

- `npm run check` runs the unit tests, the end-to-end scenarios, the OpenSpec guards, the mutation run and the plugin validation of Claude Code.
- `npm run check:matrix` runs the platform matrix: macOS natively, and Linux arm64 at Node 22.22.3, 24 and 26 in containers that run as a non-root user and are pinned by digest. The end-to-end scenarios run on the packed tarball.
- `npm run e2e:clients` starts the real clients. The owner runs it in a plain terminal and never under a client, because it refuses to run there, and in a folder that is not a git checkout it exits 3. `npm run e2e:live` needs the sandbox repository and the token of your agent. `npm run evals` makes real model calls on the owner's account, and the owner runs it in a terminal too. An agent session never runs these three. Each of them writes its own section, `e2e-clients`, `e2e-live` or `evals`, through the record port, which refuses a tree that is not clean and binds the section to the fingerprint of the release tree.
- `npm run check` also runs `npm run e2e:clients` and `npm run e2e:live` as steps, in an export of the tree that has no `.git`. A runner that exits 3 there is recorded as unavailable. A local run prints the unavailable step and still passes. A release record accepts exactly these two steps as unavailable, and only when the section of the same name, `e2e-live` or `e2e-clients`, is in the record and complete. Every other unavailable step fails a release, so run the three owner runners green on the release tree after `npm run check`.
- `npm run openspec -- guard skills-exclusion` needs the network, so it runs in this step and not in `npm run check`.
- `calmer validate release` names every release file that is wrong: the README and the docs, the version files, the two catalogs, the hook and extension paths, the files list of the package, the repository, license, homepage and bugs fields of the package, which npm provenance needs, the changelog, the integrity list and the files that v2.0.0 must not ship.

Each check writes its own section of one record. The record is the file evidence/release.json, and it holds the sections `check`, `matrix`, `e2e-live`, `e2e-clients` and `evals` for the fingerprint of the release tree. The sections `e2e-clients` and `evals` name each of `claude`, `codex` and `omp`, and a section that names fewer fails. When every section is complete, `npm run record -- --release` writes the file, and the release pull request commits it. The fingerprint leaves out only this file, so committing it does not change the fingerprint. A slice pull request never writes it, because it describes a release.

A Codex hook that never fires blocks the release. The owner trusts the plugin hooks in `/hooks` and again after each plugin update, and then the canary must be green. If no hook fires on trusted hooks, stop and bring options to the owner.

## 5. Merge the release pull request

Push the release branch and open the pull request with no reviewer requested. Merge it with `npm run merge -- <pr>`. The command refuses a tree that no record covers, and it ends in a squash merge that is tied to the head commit. If the pull request changes the gate tooling, the owner merges it.

## 6. Rename the repository and tag the release

The owner renames the repository to `ctxr-dev/calmer` in the browser, because the token of your agent has no Administration permission. Then update the local remote, check that the old name redirects, and do not reuse the old name. Move the state in two steps. First run `npm run dev:calmer -- config move github.com/ctxr-dev/github-dev-methodology github.com/ctxr-dev/calmer`, which prints a preview and moves nothing. Show the preview to the owner, and after the owner agrees run the same command again with `--apply <preview-id>` at the end.

The owner adds two rulesets with no bypass. One ruleset stops updates and deletions of `v*` tags. The other stops force-pushes and deletions of the default branch and needs a pull request, with no required status check.

Read both rulesets with `gh api`. Each must show `enforcement: active`, no bypass actor and `current_user_can_bypass: never`. If the token cannot read them, the owner reads them and tells you the result. Then tag the merge commit with the plain version tag `v<version>`, for example `v2.0.0`, and create the release with `gh release create --verify-tag` and notes on the breaking changes. A tag never moves. If a later change is needed, tag a new version.

`release.yml` runs once for the tag. It checks the version sync, recomputes the integrity list, fails if the changelog section of the version is empty and reads the release record against the tree of the tag. It writes nothing.

## 7. publish.yml publishes the package

Before the first dispatch, the owner sets up npm trusted publishing for `@ctxr/calmer` (repository `ctxr-dev/calmer`, workflow `publish.yml`, environment `npm`), disallows tokens for the package and creates the `npm` environment with a deployment rule for `v*` tags and the owner as required reviewer.

The owner dispatches `publish.yml` in the browser with the tag and approves the deployment there, because the token of your agent has no Actions permission. The workflow reads the release record against the tree of the tag, as `release.yml` does, packs with `npm pack --ignore-scripts`, compares the file list and the hash of each file with the record of the matrix, and publishes exactly that tarball with `--ignore-scripts` by trusted publishing. It treats its input as untrusted, and it uses no token.

If the trusted publisher is not set up yet, the job fails with a plain message and nothing is published. The owner sets it up and dispatches the workflow again.

## 8. Verify the published package and install it

In a clean throwaway container whose account folder is clean, run `npm view @ctxr/calmer` and `npx @ctxr/calmer doctor`. A temporary `HOME` is not enough, because the sentinel file does not follow it. Then the owner installs Calmer from the README on the three clients (on OMP after `npm run dev:omp -- --remove` in a terminal), trusts the Codex hooks in `/hooks` and runs `calmer doctor` with you. You never install the new plugin in Claude Code or Codex yourself.

## 9. Clean up the old version

Nothing of the clean-up starts before `calmer doctor` is green on all three clients and both consumer repositories are set up with `calmer init`, so that no repository is ever left without a guard. The final state holds no trace of v1: no files, folders, blocks in `AGENTS.md`, lane notes, rules, gitignore lines, client caches, marketplaces, home folder, legacy worktrees or old branches.

The v1 names are the plugin `github-dev-methodology@gdm`, its marketplace `gdm`, the home `~/.github-dev-methodology` and the markers `gdm:start` and `gdm:end`.

1. Take before snapshots, then uninstall the old plugin in Claude Code and Codex with each client's own commands, and take after snapshots. A snapshot holds a file list, hashes and non-credential settings in a `0700` folder under `/tmp`, and it holds no auth file. Delete it after the comparison.
2. Check that OMP was cleaned at the first v2 install, and restart the OMP sessions.
3. List the legacy worktrees per parent repository and every folder under the old `worktrees` that no git registry knows. Report the dirty ones and ask. Remove with `git worktree remove` without `-f`, then `git worktree prune`. Delete the old home from outside only when every unknown folder is resolved.
4. Change the tracked files of TradingTune and of the ctxr-dev umbrella with one pull request for each repository. The agent merges each one under the locks with `calmer merge`.
5. Edit the untracked files of ctxr-dev in place after you copy the originals into the snapshot folder, and show the owner the difference first.
6. Never run `git branch -D` yourself. For a branch whose squash-merged pull request makes `git branch -d` refuse, prove that it is finished (the pull request is merged, the tip equals the head of the pull request and no worktree uses it) and give the owner the exact command. Delete the remote branches of merged pull requests through `gh api -X DELETE repos/<owner>/<repo>/git/refs/heads/<branch>` after a check that the pull request is merged. Run `git fetch --prune`.
7. Remove a legacy worktree only when it is clean and its pull request is merged. List the rest for the owner.
8. Leave the nested repositories, the dated plan records, the `~/.zshrc` comment, the `gh` extension `stack` and the records of past sessions alone. List them in the allowlist with the reason.

End with the residue audit. Re-read every row of the inventory at run time and end it as cleaned, allowlisted with a reason, or an owner decision on record. Run the sweep, a read-only search for the v1 names over both consumer repositories, `~/.claude`, `~/.codex`, `~/.omp` and `~/.agents`. Its output must equal the allowlist file: an unexpected hit fails, and an allowlisted hit that is gone is reported, so the allowlist can only shrink. Then check the git state of the three repositories, a fresh clone of each consumer, and the alignment with v2 (`calmer doctor`, `calmer config explain` and `calmer status`). Send the table of row, outcome and evidence to the owner, who closes the release with a yes. A row that cannot be cleaned is listed with its blocker, and the release stays open.

## Rollbacks

1. The rename breaks installs. The old name redirects, so installs keep working. Add the marketplace again at the tag, which points it at the tag, and ask the owner to restore the old name only if the redirect fails.
2. A publish fails or is wrong. Run `publish.yml` again with the same tag, because it uses no token and runs the same read-only check. A version that is wrong is deprecated with `npm deprecate`, and a patch version is published from a new tag. A tag never moves.
3. The uninstall leaves residue. Compare the snapshots from before and after, and remove by the listed paths only.
4. A consumer clean-up pull request is wrong. Revert it. The old files stay in git history.
5. An in-place edit of an untracked file is wrong. Restore the original from the snapshot folder, which stays until the owner closes the release.
6. A row cannot be cleaned, because the guard blocks it or the owner has not decided. List it with the blocker and keep the release open. Never call the result clean.

## Definition of done

Every item gates the tag. No slice, eval or client moves to a 2.0.x release to make the tag. The release is done only when the steps that these items do not name are done as well: Gate 2 is step 2, the rename and the tag are step 6, the publish is step 7, the owner install is step 8, and the uninstall of the old plugin, the first `calmer init` in both consumer repositories and the residue audit are step 9.

1. The release record holds all five sections for the fingerprint of the release tree, each complete with no skipped test, and `release.yml` and `publish.yml` verified it at the tag.
2. The footprint test is green for every command, `branches-only` makes no GitHub call, a default run pushes and posts nothing that contains "calmer", and `refs/calmer/**` is never pushed.
3. The mutation run kills every injected guard defect.
4. The lock matrix is green through the real launcher with the real pattern data, and the deny proof is recorded on all three clients, Codex included.
5. `calmer validate release` is green on its full list of checks.
6. Every file has at most 300 lines apart from the printed exempt list, there are no comments, the import rule holds, and the copy, jargon and posted-text tests are green.
7. `COMPATIBILITY.md`, the developer docs, the README with its client pages and the table of what Calmer writes, and the documentation of the test repository are complete.
8. The G1 to G5 records exist for every client that could run, and a skipped client is listed with the blocker and never counted as green.
9. `npm run openspec:check` is green, `npm run bootstrap:check` is green, every change is archived with a receipt, and no change is left active.
10. The contribute slice is merged with its scenarios and proofs, and its live proof is recorded or recorded as not run with the reason.
11. Secret masking meets its thresholds: BLOCK finds at least 85% and MASK at least 96% of the seeds, and BLOCK makes at most 3 false matches per MB.
12. No seeded token reaches the model request on Claude Code and OMP, and a client where it cannot has its limit stated in the README and in `calmer doctor`.
13. The pattern data is at most 60 days old at the tag, and the README says that Codex is best effort and masks no result.
14. The hook timings are measured with a real process start on each client on an idle machine, with the load average recorded beside the figures.
15. `calmer doctor` shows the lines of the hardening copy items.
16. The hardening cases and their mutants are merged and measured, and the probes and the results of the token and the containers are recorded.
17. The first group of items that v2.0.0 never ships is absent from the tree.
18. The second group of items that v2.0.0 never ships is absent from the tree.

## Not in v2.0.0

### Never

- A full MCP server, or merge, apply or push over MCP.
- A TUI, a dashboard or a launcher.
- Notification channels and automatic nudges of people in the core.
- Persona agents or helper agents that ship with the plugin.
- Calmer's own database as the source of truth.
- Two-way tracker sync and silent model memory.
- Automatic WIP commits and transcript conversion.
- An own merge queue, an intent bus or agent mail.
- A stateful port allocator and the creation or management of spec folders.
- Stacks by default, hosted or commercial layers and quota tracking.

### Declined

- Generating `CODEOWNERS`.
- A scheduled pull request that refreshes the pattern data: the refresh stays manual at each tag.
- A `doctor --online` comparison of `integrity.json` with a published digest.

### Later

- Version 2.1: the metrics store, stack writes after a live proof in the test repository, the merge of the user's own green pull request by the Solo autopilot and the `triage` command. The Solo autopilot card ships in v2.0.0, and in v2.0.0 stacks are read-only plus `stack status`.
- Version 2.2: read-only MCP and the knowledge store.
- Later: `notify.command`.

## Owner steps

The agent does everything except these steps, and it asks once for each, names the step and says when it is needed. The owner does: Docker (install and start it), the token of the agent and its own `gh` settings folder, the OMP restarts and the terminal runs of `e2e:clients` and the evals, the Codex upgrade and `claude setup-token`, private vulnerability reporting, the optional proof with a second account, the rename, npm trusted publishing, the `npm` environment and the two rulesets, `calmer.dev`, the install on the three clients, the checks with the agent, the native questions during the clean-up, the `git branch -D` commands, the final yes and the optional leftovers. The owner also reads the accepted risks and the readings of the appendix before the tag, and merges the pull requests that change the gate tooling.
