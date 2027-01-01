# Decisions: config

## Config / install / rename (locked earlier)

- **D001** `active` Config lives only in user home, layers global → org → repo, exact identity match from `remote.origin.url`; upper layers are proposal templates; only a repo file activates; repo file is a full explicit snapshot with lineage; ask once per new repo with a table of what is proposed by which layer; no silent enablement for existing or future repos; deterministic offline validation.
- **D004** `active` Broad writes to global/org: diff + list of affected repos + ask + --yes.

## GitHub provider, batch D

- **D037** `active` E26: flags derived from profiles + init answers, every flag explicit in the repo snapshot; new flags agent_provenance, governance_check, metrics, stale_lifecycle, issue_forms.

## Hierarchy profiles (local://hierarchy-profiles.md)

- **D046** `active` `preset` is folded into `profile`; per-flag overrides stay.
- **D049** `active` Custom named profiles in ~/.repos-dev-methodology/profiles/*.json at global or org layer, same schema validation.

## Layered init model (owner answers, SUPERSEDES the earlier "repo snapshot = full explicit copy, upper layers are templates only" and "accept-all screen" designs)

- **D123** `active` Chain: built-in Calmer defaults (minimal impact, only what is necessary) → global → org → repo.
- **D128** `active` Inheritance is LIVE. Each layer stores only its own overrides, and the effective value is resolved on every run (repo → org → global → default). Writing to global or org shows the affected repos and asks for confirmation.
- **D129** `active` Activation is per repo. Global and org only hold settings. A repo is activated by `init` in that repo (an empty selection is enough); until then Calmer is silent there.
- **D131** `active` Built-in defaults:
  - Work structure: profile flow.
  - Task quality: acceptance combined; readiness advisory; no issue forms.
  - Pull requests: PR size advisory; squash.
  - Review: review OFF (CI only; scheme A runs only when reviewers are enabled, and the no-history default follows the review settings); AI review advisory.
  - Permissions and safety: commit/push/merge/auto-merge ask every time; write fence on; Codex rules file on.
  - Transparency: claims advisory; AI disclosure hidden.
  - Worktrees: no copy list.
  - Metrics: off.

## Flexibility principles (owner answers 2026-11-24) — SUPERSEDE earlier defaults where they conflict

- **D169** `active` The built-in default workflow is a new profile "Branches and worktrees only" (no tracker). Calmer reads and writes no issues and no PRs. It does worktrees, leases, handoff, safe cleanup and the hard locks. Everything tracker-related (issues, plan sync, readiness, reviewers, metrics, context pack, PR loop reads) runs only when the user picks a profile that needs it. The six earlier profiles stay selectable; the owner picks flow in his global layer on this MacBook.
- **D170** `active` One person's needs differ per machine (work machine: Jira keys, GitHub code, `acli`, no scanning; MacBook: full setup). The per-machine global layer handles that.

## Plan rev 26 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan26-review-{arch,reliability,simplicity}.md)

- **D429** `active` `keys_version` and its counter are removed; absent means 1.

## Config-registry review round 1

- **D843** `active` The review of round 1 for outcomes task 6.2 makes the Status rules of a profile profile data, so no code names a profile. A profile carries two optional fields that default to false: `statusFromVerdict`, which makes the issue Status follow the verdict, and `keepMergedInReview`, which keeps a merged row In review until a person finishes the review. `flow`, `solo` and `scrum` set `statusFromVerdict`, and `scrum` also sets `keepMergedInReview`. A profile that sets `keepMergedInReview` without `statusFromVerdict`, or `statusFromVerdict` without `change-host` and `work-items` in `uses`, is refused by the same check for built-in and custom profiles. No profile named `kanban` exists in v2.0.0: the Kanban-style rule is the `statusFromVerdict` of `flow` and `solo`.
- **D844** `active` The review of round 1 fixes what `doctor` and the preview of a config write do with the repositories of a profile or a key. A repository uses the profile that its own layer, its organization layer or the global layer chooses, in that order, and only an activated repository counts, so a profile chosen in the global layer is not reported as unused. A layer that cannot be read is named in a `doctor` warning and in the preview of a global or organization write as not listed; it is never skipped in silence and is counted neither as changed nor as unaffected.
- **D886** `active` The review of round 1 for config-registry finding CR-4 adds three registry rows in the global layer only: `request.api_budget` (burst 40, one write every 8 seconds, spacing 1 second), `context.pack_max_chars` (4,000) and `merge.bot_logins` (`dependabot[bot]`, `renovate[bot]`). A test pins each default to the constant the code runs on, so a registry that names another number than the code fails. The modules that own those constants keep reading their own constants in v2.0.0; reading them from the registry is a stated limit until each owner changes its module.
- **D887** `active` The review of round 1 for config-registry finding CT-04 makes a layer file read as the core contracts require: a key that the registry does not list is warned about and ignored on read. `readLayer` drops the key and names it, `calmer config explain` and `calmer doctor` print the warning, `config set` of such a key stays refused, and a write or an unset of another key keeps the unknown key in the file, so a key of a newer calmer is never lost in silence. A key that the registry lists but that sits on a wrong layer, or that holds a wrong value, is still a hard error.
- **D888** `active` The review of round 1 for config-registry findings CR-7 and CR-8 changes `config move --apply`. A layer counts as unchanged since the preview only while a digest of the whole layer document equals the digest the preview stored, so a changed value is a change, not only a changed key name. A move that stopped after it wrote the layer under the new name finishes when the same preview is applied again, if that layer equals the old layer under the new scope stamp; the layer under the old name is removed last. A layer under the new name that differs from the old one still refuses the move with exit 5.

## Review round 2 (config-registry and init-harness)

- **D945** `active` The preview of a global or organization write compares, for each repository, the effective value before and after the write, with the global, organization and repository layers merged as `config explain` merges them, and lists the repository as unaffected only when that value is equal. A repository that only overrides some entries of an object key is therefore listed as changed, because it inherits every other entry; the round 1 rule that listed any repository holding the key as unaffected told the user that nothing changes where the key still changes. An organization write lists only repositories that are set up, since the organization layer never reaches the others. A layer that cannot be read keeps the rule of D844. See D004 and D844.
- **D946** `active` `config explain` of a lock key and the lock line of `doctor` show, in a repository that is not set up, what the hooks enforce there and nothing else: the global entry of the merge, auto-merge, push and pull-request locks with `scoped` shown as `ask`, or no lock. The organization layer, the built-in defaults and `permissions.commit` are never shown as enforced there. Both read the global layer through the same global-only resolution as the hook, so a line never says that a lock protects a repository that the hook leaves open. See D208, D229 and D233.
- **D947** `active` `config set --scope org` in a repository with no origin is refused at the preview with exit 2 and the same sentence as the apply, so no preview exists that `--apply` can never apply. See D004.

## Review round 5, low findings: the session text (rows R5-OU-21 and R5-OU-22, area ou)

- **D1228** `active` The review of round 5 for config-registry (findings R5-OU-21 and R5-OU-22, low, area ou) keeps the session-text filter inside its limit and writes a stranded joiner as an escape. `core/config/session-text.mjs` cuts by UTF-16 units and drops a surrogate pair that would cross the limit, so a row never passes 200 units, and the refusal escape runs twice, so a zero-width joiner that a first pass leaves at the edge of an escaped character becomes an escape as well. Mutants M2718 to M2720.

## Review round 7: the context pack size (row R7-WT-3, area wt)

- **D1317** `active` The review of round 7 for config-registry (finding R7-WT-3, medium, area wt) amends D886 for one row. `config set --apply context.pack_max_chars 600` exited 0 and `config explain` printed 600 while the pack stayed at 4,000, because only D886 said that the key is not read. `core/context/pack.mjs` now reads `context.pack_max_chars` through the config reader, keeps the default of 4,000 for a value that is not a positive whole number, and names the limit it cut at in its cut line. The registry row takes an integer from 500 to 16,000, so `config set` refuses 499 or 16001 before it prints a preview. D886 stays in force for `request.api_budget` and `merge.bot_logins`, which are still read from their modules' constants, a stated limit. Mutants M3156 to M3160.

## Review round 7: the fingerprint of a repository move (rows R7-CI4-3 and L3, area ci4)

- **D1355** `active` The review of round 7 for config-registry (findings R7-CI4-3 and L3, area ci4) makes `config move` check the stored fingerprint files of both names before anything moves and carry a record byte for byte. The move read the fingerprint of the old name before `moveWork` but the one of the new name only after it, and wrote the carried record again through `writeKind`, so a file that is valid JSON but not a record of the current version (`[1,2,3]`, `"x"`, no `v`, `"v": 1`) failed the write after the layer and the worktrees had moved and every re-run failed the same way, a file of a newer version at the new name failed after the move too, and the bytes changed their key order, spacing and ending. `fingerprintToCarry` in `core/config/move-fingerprint.mjs` now reads both files first: a file that is not a record is not carried and stays where it is, with exit 0, and a file of a newer version at either name stops the move with exit 6 before any change. The carry copies the bytes with `copyFileKind` and then removes the old file. The layers spec states it. Mutants M3506 to M3509; M1156 follows the changed line. Tests: `tests/config/move-fingerprint-record.test.mjs`. The same review found that a symlink at a fingerprint file (followed on read, refused on write), and in the same way at a layer file, let the move write the worktrees and the leases and then fail on every run. `refuseLinks` in `core/config/cmd-move.mjs` now looks at the layer file and the fingerprint file of both names with `lstat` before anything moves and stops with exit 5, naming the link. Mutants M3599 to M3602. Tests: `tests/config/move-linked-file.test.mjs`.
