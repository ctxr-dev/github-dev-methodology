## 1. Untrusted text and acceptance (core/acceptance)

- [x] 1.1 Wrap forge text as untrusted, strip Calmer-looking markers, and flag `VERIFY:` lines by the permission read (cases C216 and M69)
- [x] 1.2 Acceptance rules AC, A, B and C: forms, scenario limits, Unchanged scenario, red-on-base, no execution of issue text
- [x] 1.3 Readiness rubric in strict, advisory and dynamic modes with one-line fixes, and the brief-file advisory
- [x] 1.4 Registry rows acceptance.form, readiness.mode, issue_forms.generate and plan.milestone in assets/registry/task-quality.json, with tests/fixtures/config/keys-catalog.md regenerated. Note: assets/registry/copy/structure.json still binds Q1.3 and Q2.1 to Q2.3 to key null, so the init menu does not write these keys yet; that binding is owned by init-harness
- [x] 1.5 Strip a marker nested inside another HTML comment, and read the comments of an issue through the optional tool `workItems.comments(number)` (the shape `{ who, association, text }` that the context pack reads).

## 2. Validate, labels, claims, iterations

- [x] 2.1 `validate issues`, `validate tree [--up]` and `validate labels` with sizes per profile and the profile-switch rule. Stated limit: the week limits (epic 6 weeks, feature 2 weeks, task 1 week and one pull request) are guidance for the author and are not measured, because the work-item model holds no duration; the spec and design say so
- [x] 2.2 Labels: locked set, `area:*`, descriptions, archive through REST
- [x] 2.3 Claim refusal with open blockers
- [x] 2.4 `iterations extend --count N` with preview and confirmation. Note: the write document `update-iterations.graphql` follows the research notes and is unverified against the live schema until a sandbox project exists

## 3. Plan sync

- [x] 3.1 Manifest parse, `body_file` inside the manifest folder, ledger and marker
- [x] 3.2 Preflight of types and fields by owner type with the `type:epic` fallback
- [x] 3.3 GraphQL `createIssue`, `addBlockedBy`, iterations, read-back with exit 1 on mismatch. Done: the manifest names the project (`project_url`) and each item sets project fields (`project_fields`, an iteration by its title); a created issue joins the project in the `createIssue` call (`projectV2Ids`), an issue kept or adopted from an earlier run joins with `addProjectV2ItemById`, the fields are written with `updateProjectV2ItemFieldValue` only where the read-back differs, and the read-back exits 1 on a mismatch; tested on the fake store and the fake transport in `tests/work-items/plan-project.test.mjs`. Stated limit: the four project documents (`project-fields`, `project-item`, `add-project-item`, `set-project-field`) were checked against the live GitHub schema and `project-fields` was run read-only against two organization projects, but no write was sent to a live project because no sandbox project exists, as for task 2.4
- [x] 3.4 Unknown-outcome resolution by the creator's login and the bounded heading parse (hardening cases C152 and C153)
- [x] 3.5 `--dry-run`, creation rate and the milestone answer
- [x] 3.6 The row `plan.epic_marker` in assets/registry/task-quality.json and its reader in plan sync, so that init question Q1.2 has a row to bind

## 4. Checks

- [x] 4.1 Plan, validate and claim tests on the fake `gh` handlers. Done: the in-memory transport tests in `tests/work-items/` serve the real GraphQL documents and the two fake-gh handlers (create-issue, add-blocked-by); `e2e/scenarios/03-work-items.scenario.mjs` runs `plan sync` (dry run, create, rerun with the ledger), `validate tree`, `validate tree --up`, `validate issues` and the blocked, free and human claims through the fake `gh` binary, with the repository, search and labels handlers serving the preflight, marker-search and label shapes; the held-claim scenario of 4.3 runs there too (PR #215).
- [x] 4.2 Doctor check, release check and sink file for work-items
- [x] 4.3 Return the assignees of the issue as read before the claim from `claimIssue` (the `blockers` document asks for `assignees(first: 20)`), the holders (assignees other than the login), and refuse a held issue before any write when the caller passes `stopIfHeld`, so the worktrees change can act on another holder. Done: `tests/work-items/claims.test.mjs` on the fake transport and scenario 03 through the fake `gh` binary (the e2e handler serves assignees since PR #215).
