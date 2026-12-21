## Purpose

The release of v2.0.0 runs in a fixed order on the dev machine: integrate, review and secure, merge, rename, tag, publish and the owner's install. Each step has a gate, and the two verifying workflows only read the record that the dev machine wrote.

## ADDED Requirements

### Requirement: Release candidate passes the full local check set

The release candidate SHALL run `npm run check`, `npm run check:matrix` (macOS natively and Linux in digest-pinned non-root containers: arm64 at Node 22.22.3, 24 and 26, with the e2e on the `npm pack` tarball), `e2e:live`, `e2e:clients`, `npm run evals` on all three clients and the `skills-exclusion` guard, each writing its section of one record. Nothing SHALL run on GitHub.

**Decisions**: D199, D276, D279

#### Scenario: The checks run on this machine
- **GIVEN** the release candidate tree
- **WHEN** Main runs the checks of the release step
- **THEN** each check writes its record section and no GitHub Actions run is started

### Requirement: A Linux matrix leg needs git and ps and excuses a skipped test only by name

A Linux leg of `npm run check:matrix` SHALL need `node`, `git` and `ps` in its image and no `gh`, and its node24 and node26 images SHALL hold `git` and `ps`. A packed leg SHALL excuse a skipped test only when `tests/tools/gate/image-skips.json` names it, and SHALL list each excused skip in its entry. Any other skip stays a skip that `verify` refuses.

**Decisions**: D1000, D1001

#### Scenario: A listed image-only skip is reported and passes
- **GIVEN** a Linux leg in which only tests named in `image-skips.json` are skipped
- **WHEN** the leg is recorded and the record is verified
- **THEN** the entry lists each excused skip with its spec and decision, and `verify` passes it

#### Scenario: A skip that no entry names fails
- **GIVEN** the same leg with one more skipped test that no entry names
- **WHEN** the record is verified
- **THEN** `verify` fails with `node22: 1 skipped`

#### Scenario: An image with no gh is complete
- **GIVEN** a pinned image that holds `node`, `git` and `ps` and no `gh`
- **WHEN** the leg checks its tools
- **THEN** it reports no missing tool

#### Scenario: The native leg excuses no skip
- **GIVEN** the native leg with one skipped test that `image-skips.json` names
- **WHEN** the leg is recorded
- **THEN** the skip is counted and `verify` refuses it

#### Scenario: An unreadable report of skipped names excuses none
- **GIVEN** a packed leg whose report of skipped test names cannot be read
- **WHEN** the leg is recorded
- **THEN** every skip is counted and `verify` refuses the leg

### Requirement: Every release check is green with no slip order

Every check of the release step MUST be green, with no slip order: the guards G1 to G5 all block, and the Codex hook proof is green (plugin hooks trusted in `/hooks`, a hook fires, the canary is green).

**Decisions**: D199, D200

#### Scenario: A failing guard blocks the release
- **GIVEN** the record of one of G1 to G5 is red
- **WHEN** release readiness is judged
- **THEN** the release is not ready and nothing is deferred to a 2.0.x release

### Requirement: A Codex hook that never fires blocks the release

If no hook fires on Codex with its plugin hooks trusted in `/hooks`, the release SHALL stay blocked: the agent investigates and comes to the owner with options and never releases silently. Codex skips a hook that has no trust record until the owner trusts it in `/hooks`, so an untrusted hook is not a Codex defect; the owner trusts it again after a plugin update. A client that honours neither deny form SHALL read as not enforced, `doctor` SHALL be red for it and the release SHALL wait.

**Decisions**: D201, D218, D327, D743

#### Scenario: No hook fires on Codex
- **GIVEN** a Codex whose plugin hooks are trusted in `/hooks` and whose canary never fires
- **WHEN** the release step is reached
- **THEN** the release stays blocked and the agent brings options to the owner

#### Scenario: Codex hooks were never trusted
- **GIVEN** a Codex whose canary shows no hook fired and whose plugin hooks have no trust record (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json)
- **WHEN** the release step is reached
- **THEN** the agent asks the owner to trust the hooks in `/hooks` and runs the canary again

### Requirement: Client proofs and evals run only in the owner's terminal

`e2e:clients` and `npm run evals` SHALL be run by the owner in a terminal when the agent asks (owner step 1e) and never by Main's own session, because they start real clients and the evals make real model calls on the owner's account. Each writes its section of the one record.

**Decisions**: D571, D605

#### Scenario: The agent needs the client proofs
- **GIVEN** the release candidate is ready for them
- **WHEN** the agent asks the owner
- **THEN** the owner runs both commands in a terminal and Main's session runs neither

### Requirement: The agent's token is narrow and its settings folder is its own

`e2e:live` SHALL run on the agent's fine-grained token, which lists the sandbox and this repository with Contents and Pull requests read and write and no Administration, Environments, Deployments, Workflows, Actions, Secrets or Variables permission. The agent's `gh` SHALL use its own settings folder through `GH_CONFIG_DIR`; `GH_TOKEN` and `GITHUB_TOKEN` stay unset.

**Decisions**: D155, D463, D730

#### Scenario: The token class of the agent is read
- **GIVEN** a classic or login token in the settings folder of the agent
- **WHEN** the first token read runs
- **THEN** the check fails

### Requirement: An admin login in the default folder is a warning, not a refusal

By the owner's decision of 2026-12-03 the owner may keep an admin login in the default `gh` folder or the keychain for other projects. `bootstrap:check` and `e2e:live` SHALL print one warning that states the limit and SHALL NOT refuse it.

**Decisions**: D730, D746, D871

#### Scenario: The default folder holds an admin login
- **GIVEN** a classic or login token in the default `gh` folder or the keychain
- **WHEN** the second token read runs
- **THEN** the check prints one warning that states the limit and does not fail

### Requirement: Gate 2 security review precedes the tag

Before the tag the full repository SHALL have an OMP security review with the `security_scan` device and `security-reviewer` agents. Each finding SHALL be fixed before the release or recorded with the owner as an accepted risk. The findings table goes in the release PR description and the full report stays outside the repository.

**Decisions**: D213, D570

#### Scenario: A finding is left
- **GIVEN** a Gate 2 finding that is not fixed
- **WHEN** the tag is prepared
- **THEN** the finding is recorded with the owner as an accepted risk or the tag waits

### Requirement: The release checks the version sync and the package contents

The release run SHALL check the hook-path checks, the version sync (`package.json`, plugin manifests, a marketplace entry without `version`) and `npm pack --dry-run`, whose file list holds no tests, fixtures, evals or credential files and does hold the pattern data `assets/data/secrets/**` with its notices and manifest. `validate release` refuses data older than 60 days, so Main runs `npm run secrets:refresh` first.

**Decisions**: D078, D306, D614

#### Scenario: The secret data is stale
- **GIVEN** pattern data older than 60 days
- **WHEN** `validate release` runs
- **THEN** it fails until `npm run secrets:refresh` has run

### Requirement: Every slice change is archived and the record is complete

Before the release PR every slice's OpenSpec change SHALL be archived with a receipt and no active change SHALL be left. The record SHALL have all five sections for the fingerprint of the release PR head; `claude plugin validate --strict` runs inside `check`. The archive and the integrity list SHALL be made before the checks that write the record, because both change the fingerprint.

**Decisions**: D078, D267, D268, D1050

#### Scenario: A change is still active
- **GIVEN** one slice change that is not archived
- **WHEN** the release is prepared
- **THEN** the release PR is not opened

#### Scenario: The archive comes after the checks
- **GIVEN** a record written before the archive and the integrity list were committed
- **WHEN** the fingerprint of the release PR head is computed
- **THEN** it differs from the record and the release PR is not opened

### Requirement: The release PR commits the record as evidence/release.json

The release PR SHALL commit the verified record as `evidence/release.json`, written by `npm run record -- --release`, so that no call names a path under the home. The command writes the file and asks nothing.

**Decisions**: D528, D604

#### Scenario: The record is committed
- **GIVEN** a verified record at the strict base
- **WHEN** `npm run record -- --release` runs
- **THEN** `evidence/release.json` is written and no home path appears in the call

### Requirement: The release PR commits the plugin integrity list as a tripwire

The release PR SHALL commit `plugins/calmer/integrity.json`, the sha256 of every other file of the plugin folder, written by the release tool `tests/tools/release/integrity.mjs` and not by a generator of `tests/tools/gen`. `validate release` recomputes it, `.github/workflows/release.yml` checks it at the tag and `doctor` compares an installed plugin with it; the README and `doctor` say that it is a tripwire for accidents and partial updates and not integrity protection.

**Decisions**: D078, D604

#### Scenario: A file of the plugin changed after the list was written
- **GIVEN** the recomputed sha256 of one file differs
- **WHEN** `validate release` runs
- **THEN** it fails with the difference

### Requirement: validate release regenerates the exit table

`validate release` SHALL regenerate the exit table of wave 0 and fail on a difference from the committed page or from an adapter.

**Decisions**: D342, D665

#### Scenario: An adapter drifts from the page
- **GIVEN** an adapter field that differs from the committed exit table
- **WHEN** `validate release` runs
- **THEN** it fails naming the difference

### Requirement: The release PR merges through the guarded merge command

The agent SHALL push `feat/v2` (the pre-push hook refuses a tree that no record covers), open the PR with no reviewer requested and merge with squash through `npm run merge -- <pr>` once it finds a covering record at the strict base. The merge ends in `gh pr merge --squash --match-head-commit`. The squash message is clean: it has no placeholder `Co-authored-by` line.

**Decisions**: D089, D274, D286, D748

#### Scenario: No record covers the tree
- **GIVEN** a pushed tree with no covering record
- **WHEN** the agent runs `npm run merge`
- **THEN** it refuses and no `gh pr merge` runs

### Requirement: Gate-tooling pull requests are merged by the owner

If the release PR changes the gate tooling, the owner SHALL merge it. The same rule applies to every slice and archive PR of waves 0 to 4, and the wave -1 PR is merged by the owner.

**Decisions**: D284

#### Scenario: The PR touches the owner-merge list
- **GIVEN** a release PR that changes the gate tooling
- **WHEN** the agent runs `npm run merge`
- **THEN** it exits 4 and the owner merges

### Requirement: The owner renames the repository and the agent follows

The owner SHALL rename the repository to `ctxr-dev/calmer` in the browser, because the agent's token has no Administration permission. The agent then updates the local remote, verifies the redirect, does not reuse the old name and runs `npm run dev:calmer -- config move github.com/ctxr-dev/github-dev-methodology github.com/ctxr-dev/calmer`. The tree already says `ctxr-dev/calmer` everywhere, because provenance binds to the repository name.

**Decisions**: D103, D203

#### Scenario: The owner has renamed the repository
- **GIVEN** the old name redirects
- **WHEN** the agent moves the state
- **THEN** state, leases and worktrees follow the new name

### Requirement: The tag and the release notes

After the rename the agent SHALL tag `v2.0.0` and write the GitHub release notes on the breaking changes, both with its own token. A tag SHALL never move.

**Decisions**: D203, D449

#### Scenario: The tag exists
- **GIVEN** a published `v2.0.0` tag
- **WHEN** a later change is needed
- **THEN** a new version is tagged and the old tag does not move

### Requirement: release.yml verifies the tag once

`.github/workflows/release.yml` SHALL be the one workflow that runs on its own, once per tag. It checks the version sync, recomputes `plugins/calmer/integrity.json` and fails on a difference, fails if the `## [2.0.0]` heading of `CHANGELOG.md` is empty, and runs a read-only `verify` of `evidence/release.json` against the tag's tree (recomputed fingerprint and all five sections). A runner never writes a record.

**Decisions**: D430, D604

#### Scenario: The record does not match the tag
- **GIVEN** a record whose fingerprint differs from the tag's tree
- **WHEN** `.github/workflows/release.yml` runs
- **THEN** it fails and writes nothing

### Requirement: The GitHub release needs both rulesets read first

The release SHALL be created only with `gh release create --verify-tag`, after the agent has read the two rulesets of owner step 3 with `gh api` and found both with `enforcement: active`, no bypass actor and `current_user_can_bypass: never`. If the token cannot read the rulesets, the owner reads them and tells the agent the result.

**Decisions**: D449, D730

#### Scenario: A ruleset has a bypass actor
- **GIVEN** the tag ruleset lists a bypass actor
- **WHEN** the agent reads the rulesets
- **THEN** the release is not created

### Requirement: publish.yml publishes through trusted publishing

`.github/workflows/publish.yml` SHALL be a re-runnable `workflow_dispatch` with the tag as input. It runs the same read-only `verify` at the tag commit, then `npm publish --provenance --access public` by npm trusted publishing (OIDC). The job has `permissions: {contents: read, id-token: write}`, runs in the `npm` environment that only `v*` tags and the owner's review can enter, and no token exists.

**Decisions**: D449, D604

#### Scenario: The publish is run again
- **GIVEN** a failed publish run
- **WHEN** the owner dispatches it again with the tag
- **THEN** the same verify runs again and no token is used

### Requirement: The publish job publishes the checked tarball and treats its input as untrusted

Before it publishes, the job SHALL pack with `npm pack --ignore-scripts`, compare the file list and the sha256 of each file with the record of the matrix, and publish exactly that `.tgz` with `--ignore-scripts`. Every `uses:` SHALL be pinned to a full commit SHA, and `inputs.tag` SHALL be passed in an environment variable and checked against the pattern of a plain version tag before any step uses it.

**Decisions**: D449

#### Scenario: The tag input is not a plain version
- **GIVEN** an `inputs.tag` that is not a plain version tag
- **WHEN** the job starts
- **THEN** it fails before any other step uses the value

### Requirement: The owner dispatches and approves the publish

The owner SHALL dispatch publish.yml in the browser (Actions, Run workflow, with the tag) and approve the deployment there, because the agent's token has no Actions permission. An unconfigured trusted publisher SHALL fail the job with a plain message, and the owner runs it again later.

**Decisions**: D154, D449

#### Scenario: The publisher is not configured
- **GIVEN** a dispatch before npm trusted publishing is set up
- **WHEN** the job runs
- **THEN** it fails with a plain message and nothing is published

### Requirement: The published package is verified in a clean container

After the publish the agent SHALL verify `npm view @ctxr/calmer` and `npx @ctxr/calmer doctor` in a clean throwaway container whose account folder is clean, because a temporary `HOME` no longer isolates the sentinel.

**Decisions**: D103, D449

#### Scenario: The package is published
- **GIVEN** `@ctxr/calmer@2.0.0` on the registry
- **WHEN** the agent runs both commands in a clean container
- **THEN** both succeed and the container held no earlier Calmer account folder

### Requirement: The owner installs v2 from the README and doctor is green

The owner SHALL install v2 from the README on the three clients (on OMP after `npm run dev:omp -- --remove` in a terminal), trust the Codex hooks in `/hooks` and run `calmer doctor` with the agent. The agent never installs the new plugin in Claude Code or Codex. `calmer init` already ran in both consumer repos at the first OMP install.

**Decisions**: D007, D203, D294

#### Scenario: The release is published
- **GIVEN** the owner follows the README on a client
- **WHEN** the owner and the agent run `calmer doctor`
- **THEN** it is green on that client

### Requirement: The owner configures trusted publishing and the two rulesets

Before the publish is dispatched the owner SHALL configure npm trusted publishing for `@ctxr/calmer` (repository `ctxr-dev/calmer`, workflow publish.yml, environment `npm`), disallow tokens for the package, create the `npm` environment with a deployment rule for `v*` tags and the owner as required reviewer, and add two rulesets with no bypass: `v*` tags cannot be updated or deleted, and `main` cannot be force-pushed or deleted and needs a pull request, with no required status check.

**Decisions**: D154, D449

#### Scenario: The owner has not configured the publisher
- **GIVEN** the publish waits for owner step 3
- **WHEN** the agent asks right after the rename
- **THEN** the publish waits until the owner has done it

### Requirement: The owner confirms the accepted risks before the tag

Before the tag the owner SHALL read the list of accepted risks and the readings of appendix §F3 and confirm or change each: the findings that the reviewers left as stated limits, the decisions taken under the standing goals that change a barrier, and the copy items that those goals settled. The tag does not start without it; the implementation does not wait for it.

**Decisions**: D213, D571, D747

#### Scenario: Owner step 0 is not done
- **GIVEN** the owner has not confirmed the list
- **WHEN** the tag is about to start
- **THEN** the tag waits

### Requirement: Rename and publish failures have a documented rollback

`docs/dev/release.md` SHALL document these rollbacks. If the rename breaks installs, the old name redirects and the marketplace ref is re-pointed to the tag. If a publish fails, publish.yml runs again; for a wrong version, `npm deprecate` it and publish a patch; tags never move.

**Decisions**: D203, D449

#### Scenario: A published version is wrong
- **GIVEN** a wrong `@ctxr/calmer` version
- **WHEN** the owner follows the rollback
- **THEN** the version is deprecated, a patch is published and no tag moves

### Requirement: Owner steps are few, come last and are the owner's alone

The agent SHALL do everything except the owner steps of §18: administration in the browser (rename, npm trusted publisher, `npm` environment, rulesets, deployment approval, dispatch of the publish), the terminal runs of owner step 1e, merges of the owner-merge list, buying `calmer.dev` and the choices that are the owner's own. Owner actions come at the very end.

**Decisions**: D100, D154, D571

#### Scenario: An owner step is needed
- **GIVEN** a step that the agent's token cannot do
- **WHEN** the agent asks
- **THEN** it asks once, names the step and its needed-by point, and does the rest itself
