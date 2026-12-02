## 1. Ports and fakes

- [x] 1.1 Write `ports.mjs` with `Provider`, `Upstream`, `ChangeSnapshot` and `ClientAdapter`, and the neutral enums as frozen fixtures.
- [x] 1.2 Write `fake-provider.mjs`, `fake-upstream.mjs` and `fake-client.mjs` under the test helpers.
- [x] 1.3 Write the `contribute` fixture that runs from a repository with no origin, from another host and from `branches-only`, and pass it before the ports freeze.
- [x] 1.4 Freeze each client's `denyForm`, events, `askTextMax`, `askLinesMax` and `testedUpTo` in its adapter from the signed wave-0 exit table, and add the repo-rule test that compares them.
- [x] 1.5 Write `bootstrap.mjs` (the composition root) and the identity suite for the module paths it uses.
- [x] 1.6 Export the production registry, the lazily built transport and the scope-facts read from `bootstrap.mjs`, and pass the one transport to every entry in `buildContext`, so that no client or command imports a provider file.
- [x] 1.7 Compose the command context in production: `productionContext` in `bootstrap.mjs`, awaited by the dispatcher entry, with `config` as a function of a key and `contextPack` as `createContextPack` over the work items and a permission reader; prove it through the real dispatcher with the fake `gh` (a command reaches the `Snapshot` call), with no repository and no `gh`, and with a corrupt layer, and prove that commands that need no repository answer as they did.

## 2. Output, preview, contracts

- [x] 2.1 Write `output.mjs` and the envelope schema; write the golden fixtures for every frozen payload, with the hand-written seed events golden.
- [x] 2.2 Write `preview.mjs` with the generic fields, `bound.home` in the digest, `touches[]` with `from` and `to`, and the `pr-round` and `contribute-send` kinds.
- [x] 2.3 Write `data.mjs` (`loadFolder`) for the product loaders (sinks, registry, posted text, secrets dataset). The ownership loader of the gate, `tests/tools/openspec/lib/ownership.mjs`, stays a separate parser, because the gate tooling runs from a copy of the base tip and must not import product code; a test keeps it so.
- [x] 2.4 Write `launcher-contract.mjs` with the exit codes, the tokens and `REASON_MAX`.
- [x] 2.5 Write `exec.mjs` with the recorded `git`, `gh` and `ps`, the PATH rule, `execStream` and `clientAncestor()`, and the switch file reader `core/switch.mjs` with its writer rules.
- [x] 2.6 Write `paths.mjs`, `identity.mjs` and `work-key.mjs`.
- [x] 2.7 Write `calmer.mjs` (the dispatcher with the crash handlers) and the generator runner `cli.mjs` with `compat.mjs` and the generated COMPATIBILITY.md.
- [x] 2.8 Commit the forever fixture of a complete v2 home and the approved copy fixture.
- [x] 2.9 Add `shellSyntax(path)` to `exec.mjs` for the doctor, and put `core/doctor/discover.mjs` on the computed-import list of the sink rule; make the computed-import check stateless.
- [x] 2.10 Add `nodeTest(dir)` to `exec.mjs` and `removeProofTree(home, path)` to `fs-atomic.mjs` for the contribute proof, each fixed and confined to `<home>/contrib/`, with a test per refusal.

## 3. Sinks

- [x] 3.1 Write `fs-atomic.mjs` with the two modes read from the sink files, the symlink refusal and the `integrity` rule; write the schema of the sink files.
- [x] 3.2 Write the sink test with the `worker_threads`, `inherit` and hidden-spelling rules, and the test that fails on a file kind that no sink file resolves.
- [x] 3.3 Write the exec test (always piped; the stream form with a 50 MB child), the crash-handler test, the property test of the `machine` mode, and the test that the three seams mask a seeded token through the masker.
- [x] 3.4 Freeze the secret-masking contract fixtures: the signatures of `mask`, `scan` and `assertSendable`, the mask format, the `execStream` signature and the `{entries, digest}` shape; freeze the text-class contract.

## 4. Repo rules, release files and checks

- [x] 4.1 Write the repo rules (runner, import, size, comment, sink and exit-table rules) except the two that belong to the masker slice.
- [x] 4.2 Write `release.yml` (tag-triggered and read-only: it verifies the tag and creates no release), `publish.yml` (started by hand, trusted publishing), `integrity.mjs` and the tests of the three. The release tool reads the rulesets and the tarball file list and checks the `main` ruleset rule (a pull-request rule, no force-push, no deletion, no required status check) and the `v*` tag ruleset; it also writes and checks `plugins/calmer/integrity.json`, verifies the release record against the tree of the tag, and compares a packed tarball with the matrix record.
- [x] 4.3 Write `evals/BARS.md`, the root files and the owner-merge list entries for the seams.
- [x] 4.4 Make `validate release` assert every schema against its fixtures and against the real output of its command.
- [x] 4.5 Run the identity suite and the hardening cases that fall inside this slice, each with a mutation proof of its own file: C109 and C158 (`exec.mjs`), C151 (the symlink refusal of `fs-atomic.mjs`), C133, C135, C136 and C184 (the release files and `integrity.mjs`), and the switch writer part of C240 (`switch.mjs`), with the parts of the mutants M25, M29, M79, M149 and M157 that name these files.
- [x] 4.8 Make `tests/helpers/fake-provider.mjs` refuse a change host call whose argument shapes are not those of the port (`CHANGE_HOST_SIGNATURES`), with a test that brackets each signature by the argument count of the real GitHub change host, so a call site cannot pass on the fake and fail on the host.
- [ ] 4.6 Open, owned by other changes; each item is listed with the change and task that must take it, so it can be re-homed: (1) the mutant runs of M25, M29, M79, M149 and M157 through the runner: `mutation-fake-model` 1.1 (runner) and 1.3 (mutant table); (2) the `ps` record from a terminal of M149: `init-harness` 4.3 (the record) and `doctor` 1.4 (the doctor line); (3) C192: `launcher-clients-fence` 6.1 (lists C192); (4) the commands `calmer config guard off|on`: `config-registry` owns `commands/config.mjs`, but no task of any change lists the `guard` subcommand (nearest `config-registry` 2.1); (5) the command `calmer secrets off`: `secrets-controls` 2.1; (6) the hook half of C240, the agent write of the switch file and the sentinel: `authority-core` 4.1 and 5.2 hold the rows and the sentinel rules, and no task of any change lists C240 (nearest `authority-core` 7.2 and `launcher-clients-fence` 6.1, neither names it); (7) the `tarball` entry with its `files` list in the matrix record: `release` 1.2; (8) `gh release create --verify-tag` after reading both rulesets with `integrity.mjs --rulesets`: `release` 3.3.
- [x] 4.7 Let a command word hold hyphens, so the documented spelling `calmer pr request-reviews` reaches `commands/pr-request-reviews.mjs` as well as `pr request reviews`, and print a command name as its first word, a space and the rest. Cases in `tests/seams/dispatcher.test.mjs` run it through the real dispatcher.
- [x] 4.9 Mutation rows for the drift wiring of the composition root (#117): M260 in `tests/mutation/table/core-seams.mjs`, three rows against `bootstrap.mjs` (the GitHub host without drift members, a context with no probes, a provider with no lock rows), each killed by a named test of `tests/seams/compose-drift.test.mjs`. The plan appendix has no drift rows; ids from M260 on are this change's own, as the `selfheal-drift` change numbers M201 to M209.
- [x] 4.10 Stop the crash handlers from looping when nothing can be written: `printThrown` swallows a failing fixed fallback write, and `installCrashHandlers` ends the process with `EXIT.error` when the report itself rejects. Before this, a process whose stdout and stderr were unwritable (a `calmer` child whose test run was killed) re-entered `unhandledRejection` for each failed report and spun on one core until someone killed it. Cases in `tests/seams/output.test.mjs` and `tests/seams/dispatcher.test.mjs`, the second through the real entry point with an unwritable terminal and a preload that stops after 100 `unhandledRejection` events.
