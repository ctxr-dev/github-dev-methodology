## 1. Contracts table

- [ ] 1.1 Row schema, the loader, and the test that checks every row and every loaded GraphQL document
- [ ] 1.2 Rows in assets/contracts for git, the three clients (floors, lock patterns, deny form, the Codex tool list, `shellKeepsCwd` and `payloadCwdFollows`) and Calmer (`secrets.pattern-data`, kind `data`)
- [ ] 1.3 Probe allowlist with the refusal tests, the GraphQL Ping probe and schema introspection, 8 second timeout and NOT CHECKED
- [ ] 1.4 Profile rule: no GitHub probe without a GitHub profile

## 2. Drift core

- [ ] 2.1 Session, doctor and runtime tiers with the 24 hour date in `drift.json`
- [ ] 2.2 `capAuthority`, the cap-file cases (missing, corrupt, newer) and the format-versioned, 0600, atomic state file
- [ ] 2.3 Classification against 15 verified error texts and the hook-payload canary
- [ ] 2.4 Groups, lifecycle and the plain-language notice from assets/drift-copy

## 3. Command and report

- [ ] 3.1 `calmer drift` and `calmer drift report <id>` with redaction; export core/drift/redact.mjs and core/drift/report.mjs for `contribute`
- [ ] 3.2 Jargon-ban test over every user-visible string
- [ ] 3.3 Mutation proof (about 45 mutants, including cap raises and missing cap file) and hardening case C101

## 4. Checks and docs

- [ ] 4.1 Ported 107 tests plus the 29 GitHub document, REST, schema and classifier cases
- [ ] 4.2 Doctor check and release check for selfheal-drift, and the sink file
- [ ] 4.3 The stated limit for the README
