## 1. Store and pacer (core/request)

- [x] 1.1 Port the prototype tests of `api-scheduler-proto/mini` as failing tests, then port the store: one `ratelimit.sqlite` per host and login, journal DELETE, table `pace(k,v)`
- [x] 1.2 Gates on 403 and 429 with clipping on read, and sleeps in slices of at most 60 seconds
- [x] 1.3 Write pacer with burst 40, one write per 8 seconds and `--fast` per run
- [x] 1.4 Attempt rule: at most three attempts, no write retry on 5xx or transport errors
- [x] 1.5 BUSY versus corrupt, reads continue and writes exit 7 with the store unavailable
- [x] 1.6 Four-process storm test and the import test that keeps core free of providers

## 2. Transport (providers/github/transport.mjs)

- [x] 2.1 `gh api -i` with stdout parsed whatever the exit code, GraphQL `errors` as failure, and the version header from one constant
- [x] 2.2 The pure classifier and the short error text with status, first error and request id
- [x] 2.3 `assertSendable` before every spawn that carries text; a body with a seeded token never reaches the fake transport
- [x] 2.4 `maxWaitMs` of at most 30 seconds for hook-path callers; a rate limit never makes the hook wait
- [x] 2.5 Hardening case C150

## 3. Doctor and release checks

- [x] 3.1 Doctor check in core/doctor-checks/request-layer.mjs that says the store file is damaged
- [x] 3.2 Release check in commands/validate-release/request-layer.mjs and the sink file assets/sinks/request-layer.json
- [x] 3.3 Confirm the wave-0 changelog record before the slice starts: `tests/fixtures/request/changelog-reread.json` records the re-read of both changelogs since the API version date and the release check "request-layer changelog record covers the API version" fails while it is absent or stale
- [x] 3.4 State the unscheduled login read as a limit (the store is keyed by login, so the read cannot wait on a gate) and pin it in `tests/request/login-probe.test.mjs`
