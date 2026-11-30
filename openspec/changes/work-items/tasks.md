## 1. Untrusted text and acceptance (core/acceptance)

- [ ] 1.1 Wrap forge text as untrusted, strip Calmer-looking markers, and flag `VERIFY:` lines by the permission read (cases C216 and M69)
- [ ] 1.2 Acceptance rules AC, A, B and C: forms, scenario limits, Unchanged scenario, red-on-base, no execution of issue text
- [ ] 1.3 Readiness rubric in strict, advisory and dynamic modes with one-line fixes, and the brief-file advisory
- [ ] 1.4 Registry file assets/registry/task-quality.json

## 2. Validate, labels, claims, iterations

- [ ] 2.1 `validate issues`, `validate tree [--up]` and `validate labels` with sizes per profile and the profile-switch rule
- [ ] 2.2 Labels: locked set, `area:*`, descriptions, archive through REST
- [ ] 2.3 Claim refusal with open blockers
- [ ] 2.4 `iterations extend --count N` with preview and confirmation

## 3. Plan sync

- [ ] 3.1 Manifest parse, `body_file` inside the manifest folder, ledger and marker
- [ ] 3.2 Preflight of types and fields by owner type with the `type:epic` fallback
- [ ] 3.3 GraphQL `createIssue`, `addBlockedBy`, iterations, read-back with exit 1 on mismatch
- [ ] 3.4 Unknown-outcome resolution by the creator's login and the bounded heading parse (hardening cases C152 and C153)
- [ ] 3.5 `--dry-run`, creation rate and the milestone answer

## 4. Checks

- [ ] 4.1 Plan, validate and claim tests on the fake `gh` handlers
- [ ] 4.2 Doctor check, release check and sink file for work-items
