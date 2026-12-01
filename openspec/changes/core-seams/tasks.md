## 1. Ports and fakes

- [x] 1.1 Write `ports.mjs` with `Provider`, `Upstream`, `ChangeSnapshot` and `ClientAdapter`, and the neutral enums as frozen fixtures.
- [x] 1.2 Write `fake-provider.mjs`, `fake-upstream.mjs` and `fake-client.mjs` under the test helpers.
- [x] 1.3 Write the `contribute` fixture that runs from a repository with no origin, from another host and from `branches-only`, and pass it before the ports freeze.
- [x] 1.4 Freeze each client's `denyForm`, events, `askTextMax`, `askLinesMax` and `testedUpTo` in its adapter from the signed wave-0 exit table, and add the repo-rule test that compares them.
- [x] 1.5 Write `bootstrap.mjs` (the composition root) and the identity suite for the module paths it uses.

## 2. Output, preview, contracts

- [x] 2.1 Write `output.mjs` and the envelope schema; write the golden fixtures for every frozen payload, with the hand-written seed events golden.
- [x] 2.2 Write `preview.mjs` with the generic fields, `bound.home` in the digest, `touches[]` with `from` and `to`, and the `pr-round` and `contribute-send` kinds.
- [ ] 2.3 Write `data.mjs` (`loadFolder`) and move the ownership loader of wave -1 to it.
- [x] 2.4 Write `launcher-contract.mjs` with the exit codes, the tokens and `REASON_MAX`.
- [x] 2.5 Write `exec.mjs` with the recorded `git`, `gh` and `ps`, the PATH rule, `execStream` and `clientAncestor()`, and the switch file reader `core/switch.mjs` with its writer rules.
- [x] 2.6 Write `paths.mjs`, `identity.mjs` and `work-key.mjs`.
- [x] 2.7 Write `calmer.mjs` (the dispatcher with the crash handlers) and the generator runner `cli.mjs` with `compat.mjs` and the generated COMPATIBILITY.md.
- [ ] 2.8 Commit the forever fixture of a complete v2 home and the approved copy fixture.

## 3. Sinks

- [x] 3.1 Write `fs-atomic.mjs` with the two modes read from the sink files, the symlink refusal and the `integrity` rule; write the schema of the sink files.
- [x] 3.2 Write the sink test with the `worker_threads`, `inherit` and hidden-spelling rules, and the test that fails on a file kind that no sink file resolves.
- [x] 3.3 Write the exec test (always piped; the stream form with a 50 MB child), the crash-handler test, the property test of the `machine` mode, and the test that the three seams mask a seeded token through the masker.
- [x] 3.4 Freeze the secret-masking contract fixtures: the signatures of `mask`, `scan` and `assertSendable`, the mask format, the `execStream` signature and the `{entries, digest}` shape; freeze the text-class contract.

## 4. Repo rules, release files and checks

- [x] 4.1 Write the repo rules (runner, import, size, comment, sink and exit-table rules) except the two that belong to the masker slice.
- [ ] 4.2 Write `release.yml`, `publish.yml`, `integrity.mjs` and its test: the release tool reads the rulesets and the tarball file list, and checks the `main` ruleset rule (a pull-request rule, no force-push, no deletion, no required status check).
- [ ] 4.3 Write `evals/BARS.md`, the root files and the owner-merge list entries for the seams.
- [x] 4.4 Make `validate release` assert every schema against its fixtures and against the real output of its command.
- [ ] 4.5 Run the identity suite, the wave-1 gate cases and the hardening cases C109, C133, C135, C136, C151, C158, C184 and C240 with the mutants M25, M29, M79, M149 and M157.
