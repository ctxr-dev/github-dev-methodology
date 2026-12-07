## Context

Section 9 of the plan and the decisions of the tracker area set this slice. It owns the GitHub files work-items, plan-sync, validate, labels, claims and iterations under providers/github, core/acceptance, the commands plan, validate and iterations, the registry file assets/registry/task-quality.json and the sink file assets/sinks/work-items.json.

## Plan sync

- The skill's `plan` flow first runs a grill of at most five questions; answers become decision lines under the epic's `## Decision log`. Plan keys stay stable and are never renumbered.
- The ledger in the plan-ledger folder of the repository's state is primary. The body marker `<!-- plan=<plan_id>:<key> -->` carries no Calmer name, because a remote shows issue bodies.
- Preflight checks issue types and fields by owner type (organization or user), with the `type:epic` label as fallback. The row `plan.epic_marker` (`label` or `type`, default `label`, bound by init question Q1.2) decides whether an Epic item may use that fallback: with `type` the plan is refused before any create when the owner has no Epic type, and the other types keep the fallback. Reading an issue accepts both marks.
- Create with GraphQL `createIssue` (type, parent, labels, fields, project); then `addBlockedBy`, and iterations through `updateProjectV2ItemFieldValue`; read back and exit 1 on a mismatch.
- An unknown-outcome create is resolved by one paginated REST listing of the issues that the user's login created since the run started, matched client-side (the search index lags and is not used); markers from other authors are ignored. A key with a pending record in the ledger is listed the same way, from the earliest pending time, before any key is created (D935).
- `body_file` resolves inside the manifest folder; about 400 creations per hour.

## Untrusted forge text

Everything printed from GitHub into agent context is wrapped as untrusted. HTML comments that look like Calmer's own markers are stripped (S13, S14). A `VERIFY:` line of an issue is flagged "from the ticket: ask before running" and never runs without asking, unless the author has write access by the permission read. A failed read counts as untrusted, and a collaborator with permission `read` is flagged (case C216, mutant M69). Flagging by association alone was rejected because a collaborator with `read` would pass. The one-line escape of foreign text belongs to the text-classes function of `secrets-core`.

## Validation

- Acceptance rules AC, A, B and C: commands, Gherkin or both; at most five WHEN/THEN scenarios, each with at least one `VERIFY:` command or a limited `manual(...)` line; exactly one Unchanged scenario; a bug fix needs a red-on-base check; the validator never executes issue text.
- Readiness rubric: ten points, at least eight plus two hard gates, per mode (strict, advisory, dynamic), each failing point with a one-line fix (A14). With tracker `other` the advisory runs on the `--brief-file` text.
- Sizes per profile: `validate tree` reads them from the profile fields `sizes.children`, `sizes.depthCap` and `sizes.depthCapWithoutInitiative`, with no built-in number (D768). Children target 10, warn 25, fail 90 counting closed. At 90 the check fails and tells the author to link a successor epic through Relates-to; it is advice only and writes no link (D768). A profile with an Initiative level takes `depthCap` (4) and any other profile takes `depthCapWithoutInitiative` (3), so `flow`, `scrum`, `solo` and `oss-tracking` accept at most three levels. Stated limit: epic at most 6 weeks, feature 2 weeks, task 1 week and one pull request are guidance for the author; `validate` does not measure them, because no field of the work-item model holds a duration (Effort is a size and dates are optional per organization) and no mechanism is added for it.
- Labels: about 11 locked flags plus extensible `area:*`, delimiter `:`, kind, priority and size native, every label with a plain-language description; replaced labels are archived through REST and old issues are never rewritten (E8).
- Claiming an issue with open blockers is refused; dependency enforcement lives in the CLI and no workflow file is written into the user repo (E5).

## Tracker none and other

With tracker `none` or `other` the provider reads no issue; a work key is only stored and used in names.
