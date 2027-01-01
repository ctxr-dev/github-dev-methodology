# Decisions: selfheal

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D179** `active` Self-healing principle (owner): when an external surface Calmer depends on (acli, gh, git, the client hook APIs, GitHub REST/GraphQL) changes and the methodology drifts from it, Calmer must detect it and propose to the user to work on a fix of Calmer itself. This is how the system evolves. Design pending (SelfHeal).

## Tracker access is agent-driven, not hard-coded (owner 2026-11-24) — SUPERSEDES "Jira option A"

- **D190** `active` Same principle for self-healing: integrations the agent drives adapt by reading docs; only Calmer's own fixed dependencies (git, gh, client hook APIs, GitHub REST/GraphQL) need drift probes.

## Self-healing (owner answers 2026-11-24; report: local://selfheal.md, prototype local://selfheal-proto.tgz)

- **D191** `active` Option B in v2.0.0 (~640 source lines, ~107 tests):
  - a data-only `assets/contracts.json` (about 30 rows), with read-only probes behind an allowlist;
  - three tiers: a session tier at most once per 24 h, a doctor tier, and a runtime tier (a hook-payload canary plus failure classification);
  - GitHub GraphQL document validation, deprecation introspection and a merge-class mutation watch, via the scheduler;
  - `capAuthority` can only lower authority to "ask every time" for broken lock rows; only a passing check lifts it;
  - `calmer drift` and `calmer drift report <id>` write a redacted local report;
  - a plain-language session notice of ≤ 500 chars;
  - the lifecycle open → reported | dismissed → resolved.
- **D192** `active` Filing the report as an issue or PR on Calmer needs a second yes and the user's normal authority. It is specified only; the helper comes in v2.1, together with the CI deprecation watch, the hook heartbeat and G1 drift tracking.
- **D193** `active` When the active profile does not use GitHub (the built-in default "branches and worktrees only"), GitHub probes do not run at all; only git and the clients are checked.
- **D194** `active` Stated limit: probes catch about 1 in 5 changes before harm and 1 in 5 after the first failure; about 3 in 5 are invisible to probes. The locks, `onFailure:"block"` and the evals do the real protecting.
- **D749** `active` The review of round 1 fixes three details of D191 that the code and the layout had settled differently. A drift probe has a 30 second timeout, a ceiling and not a cost: a probe is a read inside a hook, so it takes the 30 second limit of inner reads, which is below the 40 second deadline of node, the 50 second launcher watchdog and the 60 second client timeout; the 8 second figure of the first spec was a cost estimate and the 60 second figure of the code was the client timeout, which no inner read may use. A probe that reaches it is NOT CHECKED and never lifts or lowers an authority. Contract rows for git, the three clients and Calmer live in `assets/contracts/<surface>.json`, one file per surface (`claude`, `codex`, `omp`, `gh`, `git`, `secrets`, `signatures`), and the drift table has no single `clients.json`; GitHub rows stay with the provider. GraphQL documents live in `assets/documents/<slice>/<name>.graphql`, one folder per slice. See D191.
- **D849** `active` The review of round 1 settles what D193 and D169 mean by "GitHub probes do not run" on the "branches and worktrees only" profile. `calmer status` and `calmer drift` make no `gh` call at all. `calmer doctor` and `calmer drift check` still read the tool itself on every profile: `gh --version`, `gh <command> --help` and `gh auth token`. Those reads ask the installed program about itself and reach no GitHub host, so they are not GitHub probes and the spec does not count them. A call that reaches GitHub from a branches-only session stays a defect, and the compose tests pin both halves: no call for `status` and `drift`, and no call outside those three shapes for `doctor` and `drift check`. See D193, D575 and D169.

## Review round 5 (selfheal-drift)

- **D1219** `active` The review of round 5 for selfheal-drift (finding R5-OU-1) widens what the redactor of `core/drift/redact.mjs` hides, so that the failing output of a contribution and a drift report leave no name of a person in them. The user and the password of an address with a scheme become `://<user>@`, unless the user part is a token that the redactor already named. The login after a tilde that no word character or digit precedes and no digit follows becomes `~<user>`, so `~other-person/src` is hidden and `~1.2.3`, `HEAD~3` and `~/` stay. A user name of six or more characters is hidden wherever no letter touches it, in any case, and a shorter user name keeps the whole-word rule. Cites D191.

## Review round 7 (selfheal-drift)

- **D1342** `active` The review of round 7 for selfheal-drift (finding R7-CI3-2) takes the home path that `calmer drift report` redacts from the account database, through `accountFolder()` of `core/paths.mjs`, and never from `HOME`. The default of the redactor was `os.homedir()`, which follows `HOME`, so with `HOME` moved away from the account home (sudo -E, su without the dash, a container, CI, launchd) the report kept the account home path. The default branch with no injected `who` is now tested with `HOME` moved. Stated limit: this row changes the drift command only. Cites D191 and D1219. Row M3392. No RV row.
- **D1352** `active` The review of round 7 for selfheal-drift (finding R7-CI4-5, medium) makes the doctor drift check fill `{plugin_root}` the way `calmer drift` and the session tier do, and `{rules_file}` with the Codex rules file that init writes (`calmer.rules` under `CODEX_HOME`, else the `.codex/rules` folder of the account) when that file exists. The check passed only the working folder, so the rows `claude.plugin-manifest` and `codex.rules-engine` read as not checked on every machine. Without the file the row stays not checked, so a machine with no Codex rules gets no false group. `calmer drift check` and the session tier left `{rules_file}` unfilled in the same way, so the doctor check, the command and the session hook fill both values with one function, `core/drift/vars.mjs`. Cites D191 and D1342. Rows M3477 to M3480 and M3551 to M3554. No RV row.
- **D1353** `active` The review of round 7 for selfheal-drift (findings L1 and L2 of area ci4) reopens a resolved group with no `noticed_at` and no `dismissed_at`, so the session notice is due once more for a relapse, and makes `calmer drift` list a group in status `reported` without the question whether to write a report. A relapse kept its old `noticed_at`, so no notice showed, and a reported group was asked for a report that was written. The copy text is not changed. Cites D191. Rows M3474 to M3476. No RV row.
