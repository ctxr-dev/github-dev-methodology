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
