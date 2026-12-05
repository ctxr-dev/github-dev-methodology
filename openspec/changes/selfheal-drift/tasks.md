## 1. Contracts table

- [x] 1.1 Row schema, the loader, and the test that checks every row and every loaded GraphQL document
- [x] 1.2 Rows in assets/contracts for git, the three clients (floors, lock patterns, deny form, the Codex tool list, which the caller of `driftCheck` passes as `tools`, `shellKeepsCwd` and `payloadCwdFollows`) and Calmer (`secrets.pattern-data`, kind `data`)
- [x] 1.3 Probe allowlist with the refusal tests, the GraphQL Ping probe and schema introspection, 30 second timeout (D749) and NOT CHECKED
- [x] 1.4 Profile rule: no GitHub probe without a GitHub profile. `productionRegistry()` passes `members: githubDriftMembers({transport})` to the GitHub host, built on first use, and the hook builds probes only for a profile other than `branches-only`

## 2. Drift core

- [x] 2.1 Session, doctor and runtime tiers with the 24 hour date in `drift.json`
- [x] 2.2 `capAuthority`, the cap-file cases (missing, corrupt, newer) and the format-versioned, 0600, atomic state file
- [x] 2.3 Classification against 15 verified error texts and the hook-payload canary
- [x] 2.4 Groups, lifecycle and the plain-language notice from assets/drift-copy

## 3. Command and report

- [x] 3.1 `calmer drift` and `calmer drift report <id>` with redaction; export core/drift/redact.mjs and core/drift/report.mjs for `contribute`
- [x] 3.2 Jargon-ban test over every user-visible string
- [x] 3.3 Mutation proof (about 45 mutants, including cap raises and missing cap file) and hardening case C101

## 4. Checks and docs

- [x] 4.1 Ported 107 tests plus the 29 GitHub document, REST, schema and classifier cases
- [x] 4.2 Doctor check and release check for selfheal-drift, and the sink file
- [x] 4.3 The stated limit for the README. Done: the text is in assets/drift-copy/limit.json, a release check reads it there, and the README carries the sentence (docs-readme, PR #123); `tests/docs/lib/limits.mjs` (`driftLimitProblems`) fails the docs guard when the README sentence drifts from the file.
