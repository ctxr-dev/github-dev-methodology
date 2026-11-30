## 1. Fake gh

- [ ] 1.1 Write the fake `gh` core: a `gh` on PATH backed by a JSON world, with `gh api -i` exit and stdout semantics, rate-limit headers, secondary-limit injection, GraphQL partial errors and 304
- [ ] 1.2 Log every invocation and test the "0 calls" proof
- [ ] 1.3 Write the first handlers and validate the fixtures against the live schema dump
- [ ] 1.4 Self-test the fake `gh` semantics

## 2. Sandbox environment and copy

- [ ] 2.1 Write `tests/helpers/sandbox-env.mjs`: temp `HOME`, client configuration folders, `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_NOSYSTEM`, `GH_CONFIG_DIR`, no inherited token, sandbox-only `insteadOf`, pre-flight that `gh auth status` fails
- [ ] 2.2 Give each in-process call its account folder as a parameter and each started client a sandbox copy, so that no `HOME` moves a sentinel (case C94)
- [ ] 2.3 Write `tests/helpers/sandbox-copy.mjs` from the `git archive` export and the blob-id check of `check`
- [ ] 2.4 Test that the copy equals the export apart from the two lookup sites and fails on a third changed file
- [ ] 2.5 Test that on the host only the lookup's answer is checked (C94, M156)

## 3. Footprint

- [ ] 3.1 Write `tests/helpers/footprint.mjs` with the allowlist, which lists every state file of the home tree
- [ ] 3.2 Add the three checks: no `refs/calmer/**` pushed, no Calmer name on a remote (with the `calmer-prefixed` run that must fail), nothing written on a fresh install
- [ ] 3.3 Test that the footprint catches a stray file, a pushed `refs/calmer/**` ref and a Calmer-named branch, title, body or label (hardening case C189)

## 4. Live-guard

- [ ] 4.1 Write `tests/helpers/live-guard.mjs` with the call-shape allowlist, node-id tracking, body scan, endpoint and variable checks, PATH shim and the startup negative control
- [ ] 4.2 Test each live-guard case of section 13

## 5. Sinks file

- [ ] 5.1 Write the sinks file of the slice under `plugins/calmer/skills/calmer/assets/sinks/`
