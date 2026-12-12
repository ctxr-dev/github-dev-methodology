# Decisions: release

## Config / install / rename (locked earlier)

- **D007** `active` Agent uninstalls old plugin from Claude, Codex, OMP and old home dir; owner installs new plugin manually from README.
- **D008** `active` TradingTune and ctxr-dev: remove every trace (folder, AGENTS.md block, lane notes), then run `rdm init` with the owner live.

## Stacked PRs (local://stacking-tools.md)

- **D056** `history` (superseded by D082) Node engines superseded: >= 22.22.3 (see API scheduler).

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D078** `active` Distribution: pin ref + sha, bump the plugin version every release, `claude plugin validate --strict`.

## Plan review outcomes (local://v2-review-consolidated.md) — owner answers

- **D083** `active` Scope: defer stack writes to v2.1 (after a live sandbox proof), the knowledge store + vectors to v2.2, deployment/incident metrics to v2.1 (keep 9 flow metrics), and `rdm triage` to v2.1. In v2.0.0 stacks are read-only plus `stack status`.

## PR splitting (local://pr-splitting-report.md) + part 4 — owner answers

- **D154** `active` Owner actions come at the VERY END, as the last steps after everything else: buy `calmer.dev` (check the price first), and add the npm token for `@ctxr/calmer`.

## Init copy review (local://init-copy.md) — owner answers

- **D166** `active` release-please is renamed to "Automatic version releases from PR titles (for example, release-please)", with the plain explanation (reads `feat:`/`fix:` titles, bumps the version and writes the change list; Calmer then checks PR titles and suggests one-commit merges). Default off.

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D182** `active` DoD item 12: "G1-G5 records exist for every client that could run; skipped clients are listed with the blocker. A skipped client is never green."

## Plan rev 3 review (owner answers 2026-11-24; reports: local://plan3-review-{arch,reliability,simplicity}.md)

- **D203** `active` Release order:
  1. rename the repo to `ctxr-dev/calmer`, then tag v2.0.0;
  2. npm publish as a re-runnable `workflow_dispatch` once the token exists;
  3. the owner installs v2 from the README and `doctor` is green;
  4. only then the agent uninstalls v1 and opens the TradingTune/ctxr-dev cleanup PRs, and merges them itself under the v2 locks.

## Plan rev 4 re-review (owner answers 2026-11-24; reports: local://plan4-review-{arch,simplicity,reliability}.md)

- **D219** `active` Cleanup merges: `calmer init` runs in both consumer repos together with the owner first, then the agent merges under their locks. The final state must be completely clean of the previous version (files, folders, AGENTS.md blocks, lane notes, rules, gitignore lines, client caches, marketplaces, `~/.github-dev-methodology`, legacy worktrees, old branches) and aligned with v2. Verify by a residue audit with an explicit inventory.

## Plan rev 26 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan26-review-{arch,reliability,simplicity}.md)

- **D434** `active` Not taken: generating `CODEOWNERS`, and a scheduled dataset-refresh PR (the refresh stays manual at each tag).

## Gate 1 (security review of the plan, rev 29) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-{locks,secrets,outbound,supply,security-scan-report}.md)

- **D449** `active` Publishing:
  - npm trusted publishing (OIDC) replaces the long-lived token.
  - The tarball checked by the local gate is the one published, matched by hash.
  - Tags are protected and never move, and a ruleset or the release script enforces it.
  - OMP installs from the tag ref, not `main`, and `doctor` is red when OMP tracks a branch.
  - The owner configures the npm trusted publisher at the end.

## history §R, point 17: Plan rev 13 full review: bookkeeping readings

- **D678** `plan-reading` 17(aw) **The migration command.** The decision runs a one-way migration by `doctor --fix` after a backup. This plan makes it a mutating command like the others, which prints a preview and applies through `--apply <preview-id>`, and ships it with the first release that bumps a state or config `v`, because v2.0.0 has no older format to migrate; v2.0.0 ships the rule and the forever fixture `tests/fixtures/state/v2/` (§12, §13). [Closed in revision 28 ("Plan rev 27 full review under the owner priorities"): the decision names the command `calmer migrate` with a preview, and `doctor` stays read-only]

## Release review, round 1

- **D786** `plan-reading` (amends D078) **The Claude catalog pins the tag and not the commit.** D078 asks for `ref` and `sha`. A commit cannot contain its own sha, so the Claude catalog in the release tree pins `ref: v2.0.0` and has no `sha`: a `sha` added after the tag would be a new commit that the tag does not name, and a tag never moves (D203). The pin is as strong as a sha once the owner's ruleset stops updates and deletions of `v*` tags (runbook step 6), and task 3.3 of the release change reads that ruleset with `gh api` before the agent tags. `validate release` checks that the `ref` is `v` plus the package version (task 1.7).
- **D787** `plan-reading` **The local release check does not demand the release record and the integrity list.** A slice pull request never writes `evidence/release.json` or `plugins/calmer/integrity.json`, because both describe the final tree (task 1.9 of the release change). `validate release` therefore passes a tree that holds neither, and it fails when the record exists without the list or when the list differs from the plugin folder. A release pull request that forgets both passes the local check, and the gate is at the tag: `release.yml` runs `integrity.mjs --integrity`, which exits 1 when the list is missing or differs, and `integrity.mjs --record`, which exits 3 when the record is not in the tree, and `publish.yml` runs `--record` again. The design of the release change states this limit.

## Release review, round 3 (report: local://r3-su.md)

- **D1050** `active` The review of round 3 for release (finding R3-SU-2) fixes the order of the release runbook (`docs/dev/release.md`). The checks and the record come after every step that changes a file of the release tree: the version and package check, the security review with its fixes, and the archive of the slice changes with `plugins/calmer/integrity.json`. Before this row the runbook ran the checks first and archived and wrote the integrity list afterwards, so the fingerprint of the tree changed after the record was written and `npm run record -- --release` either refused or covered an older tree. The order change was chosen over a second run of the checks after the archive, because it needs one run of every check and not two. A fix after a failed check sends the maintainer back to step 1, 2 or 3, and then every check runs again. Test `tests/release/runbook-order.test.mjs`, mutants M1619 to M1621, cited in the requirement "Every slice change is archived and the record is complete" of `release/sequence`.
