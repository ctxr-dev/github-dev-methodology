## 1. Integrate, review and secure (Main)

- [ ] 1.1 Run `npm run check` on the integrated tree and fix every finding in the slice that owns the file.
- [ ] 1.2 Run `npm run check:matrix`: macOS natively, and Linux arm64 at Node 22.22.3, 24 and 26 in digest-pinned non-root containers, with the e2e on the `npm pack` tarball. Open: no `check:matrix` runner exists yet, so the script is not in `package.json` (a script that names a missing file fails `validate release`); the change that writes the runner adds the script with it, and the run needs Docker (owner step 1a).
- [ ] 1.3 Run `e2e:live` on the agent's token; ask the owner to run `e2e:clients` and `npm run evals` in a terminal (owner step 1e). Open: `e2e:live`, `e2e:clients`, `evals` and `e2e` are in `package.json`, and `validate release` now requires `e2e:clients` and `e2e:live` too (`REQUIRED` in `tests/release/lib/scripts.mjs`, with the fixture and the tests in `tests/release`), but none of the three has been run: `e2e:live` has no scenario registered yet and needs the sandbox repository `ctxr-dev/calmer-e2e-sandbox` and the agent's token, which do not exist; `e2e:clients` and `npm run evals` start only in the owner's terminal.
- [ ] 1.4 Run the `skills-exclusion` guard, which needs the network.
- [ ] 1.5 Confirm the Codex hook proof: the owner trusts the plugin hooks in `/hooks` (Codex skips an untrusted hook until the owner trusts it, and a plugin update needs a new trust), a hook fires and the canary is green; if no hook fires on trusted hooks, stop and bring options to the owner.
- [ ] 1.6 Run the local reviewer pass, then Gate 2: the OMP security review with the `security_scan` device and `security-reviewer` agents; fix each finding or record it with the owner as an accepted risk; put the findings table in the release PR description.
- [ ] 1.7 Check the version sync, the hook-path checks and `npm pack --dry-run`; run `npm run secrets:refresh` first when the pattern data is older than 60 days. Done: `validate release` checks the four version files, the plugin entry of both catalogs (no `version`, and the Claude catalog pins `ref` to `v<package version>`), that the README and the OMP install page show the same plugin source object as the Claude catalog, the hook and extension paths, the `files` list of `package.json`, the scripts of `package.json` and the changelog section of the package version; mutants M250 to M259 cover the checks. `tests/release/docs-pin.test.mjs` fails when the README or `docs/install/omp.md` does not show that source object with its `ref`, which covers case C134 (the README install command names the tag). `node tests/tools/release/integrity.mjs --tarball` prints `ok: tarball file list`, and the tarball holds the manifest and the notices of the pattern data. The real entry point runs `validate release` and exits 0. Open: `npm run secrets:refresh` needs the network, so the owner or Main runs it first when the pattern data is older than 60 days at the tag.
- [ ] 1.8 Check that every slice change is archived with a receipt and no change is active. Open: the open tasks of the other changes are the work list, and this check passes only after the last of them is ticked and its change is archived.
- [ ] 1.9 Write `plugins/calmer/integrity.json` with the release tool and `evidence/release.json` with `npm run record -- --release`; check that `validate release` regenerates the exit table with no difference. Done: `validate release` fails when the integrity list differs from the plugin folder or lacks a file, and when `evidence/release.json` exists without the list. Open: both files describe the final tree, so Main writes them in the release PR after every slice has merged.
- [ ] 1.10 Ask the owner to read the accepted risks and the readings of appendix F3 (owner step 0).
- [ ] 1.11 Ask the owner for an idle machine (no other build, test run or agent session) and measure the result and PreToolUse hooks with a real process start on Claude Code, Codex and OMP; record the load average beside the figures and repeat any figure taken under load.
- [x] 1.12 Bump the package version for every release that changes plugin files, because `omp plugin upgrade` keys on the version and sees no change under an unchanged one; the version sync check of 1.7 covers the bump. Done: `package.json`, `plugins/calmer/package.json` and both plugin manifests are at 2.0.0, both catalogs name `calmer` with no `version`, and the Claude catalog pins `ref` to `v2.0.0`; `validate release` fails on any mismatch.
- [ ] 1.13 Ask the owner for owner step 1b: restart the OMP session after each self-install (the end of waves 3a, 3b, 4 and 5, and after a fix that changes `plugins/calmer/**`), so that the plugin loads.
- [ ] 1.14 Ask the owner for owner step 1, before wave 4: upgrade Codex to 0.156.1 or later and log in. The Codex hook proof and the Codex G1 to G5 runs block the release.
- [ ] 1.15 Ask the owner for owner step 2, before wave 4: run `claude setup-token` and make the token available to the shell that runs `npm run evals`.
- [ ] 1.16 Ask the owner for owner step 4, at any time: buy `calmer.dev` for the README and the docs, after a check of the price at the registrar.
- [ ] 1.17 Ask the owner for owner step 5, which is optional: on a machine with a tracker, let the agent read a ticket with the owner's own tool and start `calmer work <key> --brief-file <path>`. Without such a machine the tracker proof is listed as not run.
- [x] 1.18 Align the token requirement of `release/sequence` with D746: no admin login is promised away from the default `gh` folder or the keychain; an admin login there is one warning and not a refusal. `tests/release/token-reach.test.mjs` pins both requirements.

## 2. Merge

- [ ] 2.1 Push `feat/v2`, open the PR with no reviewer requested, and merge with `npm run merge -- <pr>`; the owner merges if the PR changes the gate tooling.

## 3. Rename, tag, publish

- [ ] 3.1 Ask the owner to rename the repository to `ctxr-dev/calmer`; update the local remote, verify the redirect and run `npm run dev:calmer -- config move github.com/ctxr-dev/github-dev-methodology github.com/ctxr-dev/calmer`, which prints a preview and moves nothing; after the owner agrees, run the same command with `--apply <preview-id>`. Done: `tests/tools/dev/calmer.mjs` runs the calmer entry of this repository under the script `dev:calmer` (decision D556), so the command exists. Open: it needs the owner's rename first.
- [ ] 3.2 Ask the owner for owner step 3: npm trusted publishing, the `npm` environment and the two rulesets.
- [ ] 3.3 Read both rulesets with `gh api`; tag `v2.0.0`; create the release with `gh release create --verify-tag` and the notes on the breaking changes.
- [ ] 3.4 Ask the owner to dispatch `publish.yml` in the browser and approve the deployment.
- [ ] 3.5 Verify `npm view @ctxr/calmer` and `npx @ctxr/calmer doctor` in a clean throwaway container.
- [x] 3.6 Write `docs/dev/release.md` with the six rollbacks. Done: the runbook holds the nine steps of the release, the six rollbacks, the 18 items of the definition of done, the items that v2.0.0 never ships and the owner steps; `validate release` checks the counts.

## 4. Owner installs v2

- [ ] 4.1 The owner installs v2 from the README on the three clients and trusts the Codex hooks; run `calmer doctor` with the owner.
- [ ] 4.2 Check that both consumer repos are initialised before any cleanup step.

## 5. Legacy cleanup

- [ ] 5.1 Take the before snapshots; uninstall the old plugin in Claude Code and Codex (rows M2, M3); take the after snapshots; confirm OMP was cleaned at the first self-install (row M4).
- [ ] 5.2 List legacy worktrees and orphans in the old home; delete it from outside only when every orphan is resolved (row M1).
- [ ] 5.3 Open and merge the TradingTune cleanup PR under the locks (rows T1 to T5, T7).
- [ ] 5.4 Open and merge the ctxr-dev cleanup PR under the locks (rows U1 to U3).
- [ ] 5.5 Edit the untracked ctxr-dev files in place after copying the originals; show the owner the diff first (row U4).
- [ ] 5.6 Prove each old branch finished and hand the owner the exact command; delete remote branches of merged PRs through the API; run `git fetch --prune` (rows R1, R2, T8).
- [ ] 5.7 Remove only clean, merged legacy worktrees; list the rest for the owner (row T9).

## 6. Residue audit

- [ ] 6.1 Re-read every inventory row and end it as cleaned, allowlisted or an owner decision on record. The agent writes the allowlist file, with a reason for each entry, into the snapshot folder under `/tmp` that stays until the owner closes the release; its entries are the leftovers of cleanup step 8 of the runbook: the nested repositories, the dated plan records, the `~/.zshrc` comment, the `gh` extension `stack` and the records of past sessions.
- [ ] 6.2 Run the sweep, a read-only `rg --hidden -n` search for the v1 names over both consumer repositories, `~/.claude`, `~/.codex`, `~/.omp` and `~/.agents`, and compare its output with that allowlist file: an unexpected hit fails, and an allowlisted hit that is gone is reported. `tests/repo-rules/v1-names-allowlist.json` belongs to the repository test and is not this file.
- [ ] 6.3 Check the git state of the three repos and the fresh clone of each consumer.
- [ ] 6.4 Check the alignment: `calmer doctor`, `calmer config explain` and `calmer status`.
- [ ] 6.5 Send the record of row, outcome and evidence to the owner; list any blocked row with its blocker.

## 7. Definition of done

- [ ] 7.1 Check every item of the definition of done against the evidence; a skipped client or live proof is never green.
- [x] 7.2 Write the `CHANGELOG.md` entry `## [2.0.0]` on the breaking changes before the tag. Done: the entry holds the breaking changes, the additions, the removals and the upgrade steps from v1; `validate release` and `release.yml` fail on an empty section. Check the date of the heading at the tag.
