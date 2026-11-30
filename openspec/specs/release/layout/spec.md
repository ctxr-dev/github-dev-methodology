# release/layout Specification

## Purpose
The names, the home tree, the module layout and the folder layout of Calmer v2 are fixed in one place. The rename moves the v1 plugin to the `calmer` names and leaves an empty, correctly shaped skeleton for every later slice, so that no slice has to decide where a file goes.

## Requirements

### Requirement: Brand, README title and domain are Calmer's

The brand SHALL be Calmer and the README title SHALL be `Calmer — makes parallel AI agent work calmer`. The README SHALL say that GitHub is supported now and that other hosts come later. The domain SHALL be `calmer.dev`, which the owner buys at the end of the release steps.

**Decisions**: D100, D101, D154

#### Scenario: The README opens with the brand
- **GIVEN** the README of the repository after the `docs-readme` change, which removes the README entry from the v1-name allowlist
- **WHEN** its title and first paragraphs are read
- **THEN** the title is the one above and one sentence says that GitHub is supported now and other hosts come later

### Requirement: The CLI, the plugin and the marketplace are named calmer

The CLI SHALL be `calmer`, invoked as `node <skill-dir>/scripts/calmer.mjs` with no PATH shim, and the npm `bin` entry SHALL point at the same file. The plugin and the marketplace SHALL both be named `calmer`. `claude plugin validate --strict` SHALL accept both names, proved on a scratch marketplace; the repository marketplace files stay v1 until `release` renames them.

**Decisions**: D102, D103, D078

#### Scenario: The strict validation accepts the names
- **GIVEN** the renamed plugin folder and a scratch marketplace named `calmer` that lists it
- **WHEN** `claude plugin validate --strict` runs on the plugin and on the scratch marketplace
- **THEN** both exit 0 and neither names a reserved-name problem

### Requirement: Repository, sandbox and npm names are fixed

The repository SHALL be `ctxr-dev/calmer`, renamed at release, and the sandbox SHALL be `ctxr-dev/calmer-e2e-sandbox`, private and permanent. The npm package SHALL be `@ctxr/calmer`, public, with provenance; the unscoped name `calmer` is left alone. Each client installs the plugin from the matching tag with its own commands, which the README lists.

**Decisions**: D103, D105

#### Scenario: The package carries the scoped name
- **GIVEN** the root package manifest
- **WHEN** its name and `bin` are read
- **THEN** the name is `@ctxr/calmer` and `bin` names `calmer`

### Requirement: Strings that git and a remote can see use the Calmer names

The lock reason SHALL be `calmer key=<key>`. The plan marker SHALL be `<!-- plan=<plan_id>:<key> -->`, neutral on purpose because it sits in an issue body that a remote shows. Pins SHALL be `refs/calmer/pruned/<branch>/<UTC>-<sha7>`, and every error message SHALL start with `calmer:`.

**Decisions**: D061, D119, D211

#### Scenario: An error starts with the product name
- **GIVEN** a command that fails with a usage error
- **WHEN** it prints the error
- **THEN** the first line starts with `calmer:`

### Requirement: The home is chosen once and read from the sentinel

`calmer init` run in a terminal SHALL choose the home once, `~/.calmer` by default. It reads `CALMER_HOME` only for a folder that is empty or missing and asks y/N before it uses a home other than the default. After that every hook, the launcher and the CLI SHALL read the home from the sentinel, found through the account database and never through `$HOME`.

**Decisions**: D102, D547, D555

#### Scenario: A hook ignores the environment variable
- **GIVEN** a configured machine and a `CALMER_HOME` that names another folder
- **WHEN** a hook or the CLI resolves the home
- **THEN** it returns the home that the sentinel names

### Requirement: The sentinel is one fixed file outside the home

The sentinel SHALL always be at `~/.calmer.configured`, outside the home. It SHALL hold one line, the realpath of the home, SHALL be written by `calmer init` in a terminal and by nothing else, and SHALL exist once Calmer is configured.

**Decisions**: D547, D214

#### Scenario: A configured machine has the sentinel
- **GIVEN** a machine where `calmer init` ran in a terminal
- **WHEN** the sentinel is read
- **THEN** it holds exactly one line, the realpath of the home

### Requirement: The two lock switches are terminal commands with an end time

The lock escape `calmer config guard off` and the secret-hook escape `calmer secrets off` SHALL each be a terminal command that writes `<home>/state/switch.json` with an end time.

**Decisions**: D547, D741

#### Scenario: A switch records its end time
- **GIVEN** a terminal and a configured home
- **WHEN** `calmer config guard off` runs
- **THEN** the switch file exists and holds an end time

### Requirement: Development of this repository uses the product layout

The worktrees of this repository SHALL be in `~/.calmer/worktrees/…`, and its evidence, packed copy and snapshots SHALL be in its repo layer, which holds the folders evidence, bootstrap and snapshots in Calmer's own repository only. Those folders are written by the dev and gate tools and never by the product. `~/.calmer-dev` is retired after the conversion.

**Decisions**: D288, D607

#### Scenario: The product never writes the evidence folders
- **GIVEN** a repository other than Calmer's own
- **WHEN** any product command runs
- **THEN** no evidence, bootstrap or snapshots folder appears in its repo layer

### Requirement: The home tree is private and holds the config layers

The home SHALL be created under `umask 077`, with directories 0700 and files 0600. It SHALL hold config.json (the global layer), `profiles/<name>.json`, `orgs/<host>/<owner>/{config.json,profiles/}`, `repos/<host>/<owner>/<repo>/{config.json,fingerprint.json,plan-ledger/}` (the repo config.json activates the repo) and `repos/local/<hash>/config.json` for a repository without origin.

**Decisions**: D001, D002, D049

#### Scenario: A new file is private
- **GIVEN** a fresh home and a permissive process umask
- **WHEN** Calmer writes the global config.json
- **THEN** the file has mode 0600 and its folder has mode 0700

### Requirement: Clones, leases and worktrees have their own home folders

Lease chains SHALL be under `leases/<host>/<owner>/<repo>/<key>/<epoch>.json` and worktrees under `worktrees/<host>/<owner>/<repo>/<folder>/`; `local/<hash>` replaces the three path parts of a repository without origin. The managed clone of the Calmer upstream SHALL be under `clones/<host>/<owner>/<repo>/`, and the bundle, records and preview of one contribution under `contrib/<id>/`.

**Decisions**: D005, D062, D291, D288

#### Scenario: A lease chain sits under its repository
- **GIVEN** a claim for key `ABC-123` in `github.com/acme/app`
- **WHEN** the lease is written
- **THEN** its file is under the leases folder at github.com/acme/app/ABC-123/

### Requirement: The home tree lists every state file

The home tree SHALL list each state file: `state/<host>/<login>/ratelimit.sqlite`, the hook stamps `state/hook-{pre,post,doctor}.<client>` and `state/hook-failed.<client>`, the drift, node, tool, git-config and switch files, `state/mask-unknown.<client>`, `state/deny-ignored.<client>` and `state/deny-proved.<client>`, and the drift and previews folders. The footprint test SHALL fail on a state file that the tree does not list.

**Decisions**: D118, D547, D607

#### Scenario: An unlisted state file fails the footprint test
- **GIVEN** a command that writes a state file that no tree entry lists
- **WHEN** the footprint test runs
- **THEN** it fails and names the file

### Requirement: The secret-masking files in the home have a fixed retention

The secret-masking files SHALL be `secrets.key` and secrets-allow.json (the key and the user's allowed entries, nothing else; the first record that the hook writes makes the key), the push records under `<home>/state/scan/push`, the block records under `<home>/state/scan/block` and the file `state/scan/remotes/<repo-id>.json`. Push and block records SHALL be deleted after 30 days; the remotes file SHALL NOT be.

**Decisions**: D368, D705, D714

#### Scenario: Old records are deleted and the remotes file stays
- **GIVEN** a push record and a block record older than 30 days and a remotes file of the same age
- **WHEN** the retention rule runs
- **THEN** both records are deleted and the remotes file stays

### Requirement: Core code never imports providers or clients

The code under `core` SHALL never import `providers` or `clients`, and a test SHALL enforce it. Only bootstrap.mjs and the dispatcher SHALL import all three.

**Decisions**: D036, D222

#### Scenario: A core import of a provider fails the test
- **GIVEN** a core module that imports a file of `providers`
- **WHEN** the import-rule test runs
- **THEN** it fails and names the module

### Requirement: The skill folder holds references and assets by kind

The skill folder `plugins/calmer/skills/calmer/` SHALL hold a scripts folder and an assets folder with the subfolders registry (key rows only), data, sinks (one file per slice), profiles, contracts, guard, outcome-copy, posted, documents (`<slice>-*.graphql`), contribute, secrets (dataset shards, manifest, notices) and codex (`calmer.rules`). `skill-surfaces` adds SKILL.md and the references folder; `contribute-fix-back` adds references/contributing.md.

**Decisions**: D432, D260

#### Scenario: The skeleton has every assets subfolder
- **GIVEN** the repository after the rename
- **WHEN** the assets folder of the skill is listed
- **THEN** each subfolder named above exists, and SKILL.md and the references folder are not yet there

### Requirement: The guard and data assets have fixed files

The data folder SHALL hold owners.json, overlap-topics.json and review-people.json. The guard folder SHALL hold the generated fallback.json and git-options.json and the hand-written readers.json (the verbs that only read), hook-env-allow.json (the variables that may stand in front of a verb that runs hooks) and hook-switches.json (the known switches that the banner names).

**Decisions**: D432, D532

#### Scenario: A generated guard file is not hand-edited
- **GIVEN** the generated fallback.json
- **WHEN** its generator runs again
- **THEN** the file is byte-identical, and the hand-written guard files are not touched

### Requirement: The dispatcher and the command files are found by file name

calmer.mjs SHALL be the dispatcher and SHALL find commands by file name, with no registry to edit. bootstrap.mjs SHALL be the composition root that builds `ctx` from the host-picked change host and the tracker-picked work items. Each command SHALL be one file in the commands folder (pr-watch.mjs serves `calmer pr watch`) that exports `meta{description, surfaces, needs}`.

**Decisions**: D036, D095, D222

#### Scenario: A new command file is found without a registry edit
- **GIVEN** a new command file that exports `meta` and a handler
- **WHEN** the dispatcher runs the command by its name
- **THEN** the handler runs and no registry file changed

### Requirement: Core modules are the ports and the feature modules

The core folder SHALL hold the modules ports, work-key, preview, identity, paths, output, fs-atomic, exec, data, launcher-contract and request (a generic pacer and store only), and the feature modules config, registry, init, harness-scan, naming, leases, worktrees, authority, fence, context, status, drift, watch, reviewers, outcomes, attention, round, contribute and secrets. Doctor checks SHALL live in `doctor-checks/<slice>.mjs`, found by file name.

**Decisions**: D626, D432, D222

#### Scenario: A doctor check is found by name
- **GIVEN** a new file in the doctor-checks folder
- **WHEN** `calmer doctor` runs
- **THEN** the check runs and no list was edited

### Requirement: Provider and client modules live in their own folders

The GitHub provider folder SHALL hold adapter, transport, work-items, change-host, snapshot, review-requests, governance, merge-queue, queries and upstream, with `contracts/<surface>.json` and `guard/{operations.json,patterns.mjs}`. Each of the folders for claude, codex and omp under clients SHALL hold adapter.mjs (the `ClientAdapter`), session detection, `denyForm`, hook IO and the launcher, and a question adapter.

**Decisions**: D036, D222

#### Scenario: Each client folder has an adapter
- **GIVEN** the skeleton after the rename
- **WHEN** the three client folders are listed
- **THEN** each holds adapter.mjs

### Requirement: The plugin folder holds the manifests, hooks and client files

`plugins/calmer/` SHALL hold `.claude-plugin`, `.codex-plugin`, `package.json`, integrity.json (written at release), hooks, `omp/{extension.js,stage1.generated.mjs}`, the Claude commands `commands/*.md` and one skills folder `plugins/calmer/skills/` with the main skill `calmer` and the Codex thin skills `calmer-<cmd>`, because the Codex manifest takes one skills path. Codex invokes them as `$calmer:calmer-<cmd>`. No codex/skills folder SHALL exist.

**Decisions**: D104, D078

#### Scenario: The renamed manifests sit in the plugin folder
- **GIVEN** the repository after the rename
- **WHEN** `plugins/calmer/` is listed
- **THEN** it holds both manifest folders and `package.json`, each with the name `calmer`

#### Scenario: One skills folder serves Codex
- **GIVEN** the repository after the rename and wave-0 fixture tests/fixtures/live/clients/item-07-codex.json, where a Codex manifest with several skills paths failed to install
- **WHEN** `plugins/calmer/` is listed
- **THEN** the `.codex-plugin` manifest names the one `plugins/calmer/skills/` folder, the thin skills live beside the main skill in it, and no codex/skills folder exists

### Requirement: The repository root holds the product, docs, tests and workflows

The repository root SHALL hold `.claude-plugin/marketplace.json`, `.agents/plugins/marketplace.json`, `package.json`, `README.md` and the generated COMPATIBILITY.md. It SHALL also hold `CHANGELOG.md` (current major; older majors in a changelog folder), docs/dev, e2e, evals, tests, the workflows release.yml and publish.yml in `.github`, and evidence (release.json, committed by the release PR). The marketplace files and CHANGELOG.md stay v1 until `release`.

**Decisions**: D103, D078

#### Scenario: Both marketplace files name the plugin
- **GIVEN** the repository after the `release` change
- **WHEN** both marketplace files are read
- **THEN** each lists the plugin `calmer` at the same source path

### Requirement: OpenSpec, the ledger and the generated client folders have fixed places

The root SHALL hold openspec (config.yaml, profile.json, pin.json, specs, changes, receipts and ownership with one file per change and _lists.json), the ID-ed ledger `docs/decisions.md`, the archived plan history under docs/decisions/history (each file at most 300 lines), the tool folders under tests/tools and the pre-push hook in `.githooks`. `openspec init` writes twelve workflows, 60 files, which are committed under `.claude`, `.agents` and `.omp`.

**Decisions**: D260, D264

#### Scenario: The generated OpenSpec skills are committed
- **GIVEN** the repository with the pinned OpenSpec profile
- **WHEN** the client folders are listed
- **THEN** the `openspec-*` skills and the `opsx` commands of the three clients are present

### Requirement: Calmer writes only listed files on the machine

The README table "What Calmer writes" SHALL be generated from the footprint test, and uninstall SHALL leave plain git and home files. On the machine Calmer SHALL write only the home tree (from the first `init` or `config set`; the managed clone and contribution bundles only after an explicit yes at `contribute start`), the sentinel, and in the user repo `.git` the worktree metadata, the lock reason and `refs/calmer/*`, never pushed.

**Decisions**: D118, D291, D547

#### Scenario: The footprint test sees only the listed writes
- **GIVEN** a scratch repository and a clean home
- **WHEN** `work` and `cleanup` run
- **THEN** the footprint test finds only worktree metadata, the lock reason and `refs/calmer/*` in the repository

### Requirement: Calmer writes to repositories, client config and GitHub only on explicit steps

In a user repository Calmer SHALL write nothing, except `.github/ISSUE_TEMPLATE/*` after an explicit yes. It SHALL write `~/.codex/rules/calmer.rules` by `init` after a preview and an explicit yes. On GitHub it SHALL do only what a command of the active profile does through the request layer. In the Calmer upstream it SHALL create only a fork under the user's login, one push to it and one pull request or issue, only by `contribute send --apply` after the preview and a yes.

**Decisions**: D017, D291, D118

#### Scenario: No file is written to the user repository by default
- **GIVEN** a user repository and a profile with no template question answered yes
- **WHEN** `init` finishes
- **THEN** the working tree of the repository is unchanged

### Requirement: The rename leaves the skeleton and the old names only in an allowlist

The v1 plugin folder SHALL be deleted and replaced by the skeleton under `plugins/calmer/`, with manifests and `package.json` named `calmer` and the skill folder named `calmer`; its files are not moved. The v1 tests SHALL be removed. After the rename the repo-rules and import-rule tests SHALL run, and a search for the v1 names (`github-dev-methodology`, `gdm`, `.github-dev-methodology`, `gdm:start`, `gdm:end`) SHALL hit only an allowlist.

**Decisions**: D103, D219

#### Scenario: A stray v1 name fails the search
- **GIVEN** the renamed tree and an allowlist of dated records
- **WHEN** a file outside the allowlist contains `gdm:start`
- **THEN** the search fails and names the file

#### Scenario: Files that later changes rewrite are pending allowlist entries
- **GIVEN** the allowlist after the rename
- **WHEN** it is read
- **THEN** it holds pending entries for both marketplace files and CHANGELOG.md (`release` removes them) and for README.md and AGENTS.md (`docs-readme` removes them)
