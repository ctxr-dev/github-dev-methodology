## 1. Untrusted text and acceptance (core/acceptance)

- [x] 1.1 Wrap forge text as untrusted, strip Calmer-looking markers, and flag `VERIFY:` lines by the permission read (cases C216 and M69)
- [x] 1.2 Acceptance rules AC, A, B and C: forms, scenario limits, Unchanged scenario, red-on-base, no execution of issue text
- [x] 1.3 Readiness rubric in strict, advisory and dynamic modes with one-line fixes, and the brief-file advisory
- [ ] 1.4 Registry file assets/registry/task-quality.json. Open: the rows acceptance.form, readiness.mode and issue_forms.generate make the task-quality init category live, and tests/init/live.test.mjs (owned by init-harness) still expects it to be off; tests/fixtures/config/keys-catalog.md (owned by config-registry) must be regenerated in the same step

## 2. Validate, labels, claims, iterations

- [ ] 2.1 `validate issues`, `validate tree [--up]` and `validate labels` with sizes per profile and the profile-switch rule. Open: the duration limits (epic 6 weeks, feature 2 weeks, task 1 week and one pull request) are not checked, because no issue field supplies a duration; children sizes 10/25/90, the successor-epic message, the flow 2 or 3 levels and the legacy-tree listing are done
- [x] 2.2 Labels: locked set, `area:*`, descriptions, archive through REST
- [x] 2.3 Claim refusal with open blockers
- [ ] 2.4 `iterations extend --count N` with preview and confirmation. Open: not built; it needs the sandbox project and the owner-confirmation preview (core/preview.mjs), owned by work-items

## 3. Plan sync

- [x] 3.1 Manifest parse, `body_file` inside the manifest folder, ledger and marker
- [x] 3.2 Preflight of types and fields by owner type with the `type:epic` fallback
- [ ] 3.3 GraphQL `createIssue`, `addBlockedBy`, iterations, read-back with exit 1 on mismatch. Open: the iteration write (`updateProjectV2ItemFieldValue`) and the project item write need the sandbox project, owned by work-items; createIssue, addBlockedBy and the read-back are done and tested
- [x] 3.4 Unknown-outcome resolution by the creator's login and the bounded heading parse (hardening cases C152 and C153)
- [x] 3.5 `--dry-run`, creation rate and the milestone answer

## 4. Checks

- [ ] 4.1 Plan, validate and claim tests on the fake `gh` handlers. Open: the tests run on an in-memory transport that serves the real GraphQL documents and on the two new fake-gh handlers (create-issue, add-blocked-by); a run through the fake `gh` binary needs the repository, search and labels handlers of test-harness and contribute-fix-back to serve the preflight, marker-search and label shapes
- [x] 4.2 Doctor check, release check and sink file for work-items
