## 1. Fake gh

- [x] 1.1 Write the fake `gh` core: a `gh` on PATH backed by a JSON world, with `gh api -i` exit and stdout semantics, rate-limit headers, secondary-limit injection, GraphQL partial errors and 304
- [x] 1.2 Log every invocation and test the "0 calls" proof
- [x] 1.3 Write the first handlers (`viewer`, `repository`, `rate-limit`) with fixtures that are hand-written and carry a `provenance` field that names why, until recordings replace them
- [x] 1.4 Self-test the fake `gh` semantics against the measured behaviour of `gh` 2.104.0
- [ ] 1.5 Validate the fixtures against the live schema dump: open because the wave 0 recordings (`tests/fixtures/live/api/**`) and the schema dump (`tests/tools/fetch-schema.mjs`) do not exist in the repository, so the fixtures cannot yet come from recordings
- [x] 1.6 Let a repository query that selects `pullRequest` or `pullRequests` reach the handler of that read (change-host task 3.8). Done: `tests/helpers/fake-gh/handlers/repository.mjs` `match` declines a GraphQL query whose text selects `pullRequest(` or `pullRequests(`, so the later handlers (`merge-queue-entry`, `stacks`) are reached and a pull request read that no handler serves fails with `NOT_IMPLEMENTED` instead of answering a bare repository; pinned by the last test of `tests/harness/fake-gh/handlers.test.mjs`

## 2. Sandbox environment and copy

- [x] 2.1 Write `tests/helpers/sandbox-env.mjs`: temp `HOME`, client configuration folders, `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_NOSYSTEM`, `GH_CONFIG_DIR`, no inherited token, sandbox-only `insteadOf`, pre-flight that `gh auth status` fails
- [x] 2.2 Give each in-process call its account folder as a parameter, so that no `HOME` moves a sentinel (case C94)
- [x] 2.3 Write `tests/helpers/sandbox-copy.mjs` from the `git archive` export and the blob-id check of `check`, with the node lookup module as the first lookup site
- [x] 2.4 Test that the copy equals the export apart from the lookup sites and fails on a third changed file
- [x] 2.5 Test that on the host only the lookup's answer is checked (C94; the node lookup half)
- [x] 2.6 Install the sandbox copy for each client that a test starts. Done: the `e2e` change owns it: `installProduct` in `e2e/scenarios/lib/product.mjs` builds one sandbox copy per world, and `wireClient` in `e2e/clients/setup.mjs` points Claude (`--plugin-dir`), OMP (`-e <copy>/omp/extension.js`) and Codex (`codex/hooks.json`) at that copy; the pin that no client runs the plugin of the repository is task 3.3 of the `e2e` change
- [x] 2.7 Add the launcher home-lookup site to `DEFAULT_SITES` and test the launcher half of the lookup answer (M3200). Done: `LAUNCHER_LOOKUP_SITE` in `tests/helpers/sandbox-copy.mjs` rewrites the single `eval "account=~$user"` line of `plugins/calmer/skills/calmer/scripts/clients/launcher.sh` to the sandbox account folder; `tests/harness/sandbox-copy.test.mjs` covers the build, the fail-closed shape check and a real launcher run under a hostile `HOME` and `CALMER_HOME`; rows `m156-sandbox-copy-*` in `tests/mutation/table/test-harness.mjs` are killed by `node tests/mutation/run.mjs --only M3200`.

## 3. Footprint

- [x] 3.1 Write `tests/helpers/footprint.mjs` with the allowlist, which lists every state file of the home tree
- [x] 3.2 Add the three checks: no `refs/calmer/**` pushed, no Calmer name on a remote, nothing written on a fresh install
- [x] 3.3 Test that the footprint catches a stray file, a pushed `refs/calmer/**` ref and a Calmer-named branch, tag, commit message, title, body, label or comment (hardening case C189)
- [x] 3.4 Run the default-config scenario and the `calmer-prefixed` scenario against the product and the hook call on a fresh account. Done: `e2e/scenarios/02-branches-only.scenario.mjs` runs all three through the real CLI in a throwaway home with the fake `gh` and the footprint check (`branches-only runs from init to cleanup with 0 GitHub calls, the default config and a clean footprint`, `the explicit calmer-prefixed card pushes calmer/ names, so the name check can fail` and `a hook call on a fresh account leaves the home folder, its state folder and the sentinel absent`); `e2e` task 1.4 carries the same run

## 4. Live-guard

- [x] 4.1 Write `tests/helpers/live-guard.mjs` with the call-shape allowlist, node-id tracking, body scan, endpoint and variable checks, PATH shim and the startup negative control
- [x] 4.2 Test each live-guard scenario of the spec against the fake `gh` as the wrapped `gh`
- [ ] 4.3 Run the live-guard against the real `gh` with the agent's fine-grained token after the two token reads of `bootstrap:check` pass: open because the sandbox repository `ctxr-dev/calmer-e2e-sandbox`, the agent token and `bootstrap:check` do not exist yet

## 5. Sinks file

- [x] 5.1 Confirm that this change declares no sink kind and has no `assets/sinks/test-harness.json`: the helpers write only into temp folders of a test and the product code of this change writes no file, which `tests/repo-rules/sinks.test.mjs` enforces; a sink file needs at least one kind that a `writeKind` call uses

## 6. Layer commands

- [x] 6.1 Add the seven layer scripts to the root `package.json` and compose `npm run check` from the unit, e2e and mutation steps with `absent` for a missing runner. Done: the seven scripts exist (`test`, `e2e`, `e2e:clients`, `e2e:live`, `evals`, `mutate` and `check:matrix`, `package.json:34`, runner `tests/tools/gate/matrix.mjs`), and `check` runs `unit`, `e2e`, `openspec`, `mutate`, `e2e:clients` and `e2e:live` through `SCRIPT_STEPS` in `tests/tools/gate/steps.mjs`, with `absent` for an optional runner that is missing; `evals` runs by hand; `node --test tests/gate tests/tools` passes (172 of 172).
