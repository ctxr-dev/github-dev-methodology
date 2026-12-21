## Purpose

The GitHub side of a contribution and the locks around it: the Upstream port, the fork, push, pull request and issue writes, the denial of plain pushes from a managed clone, the maintainer routine for outside pull requests and the offline and live proofs.

## ADDED Requirements

### Requirement: ctx.upstream is a separate port for the Calmer repository

`ctx.upstream` SHALL be an optional port `Upstream{viewer, repoPolicy, fork, push, createPull, createIssue, search}` built by `bootstrap` for `github.com/ctxr-dev/calmer` with the user's GitHub credentials, whatever the host or remote of the current repository, and not part of `Provider`. The contribute core SHALL consume it and never call GitHub (D911 lists the places that only name it); a user with no credentials cannot contribute and `doctor` says so.

**Decisions**: D331, D318, D911

#### Scenario: Contribute works from a repository with no origin

- **GIVEN** a repository with no origin remote
- **WHEN** `contribute` runs
- **THEN** it reaches the upstream through `ctx.upstream` and does not fail on the missing origin

### Requirement: The GitHub side is one provider file with a frozen contract

The GitHub adapter of the port SHALL live in `plugins/calmer/skills/calmer/scripts/providers/github/upstream.mjs` with the contract `plugins/calmer/skills/calmer/scripts/providers/github/contracts/contribute.json`, and its GraphQL in `assets/documents/contribute-fix-back/ct-*.graphql`. It SHALL use REST `POST /repos/{o}/{r}/forks` and `POST …/pulls` through the request layer, and plain `git push` to a `fork` remote.

**Decisions**: D296, D311

#### Scenario: The adapter goes through the request layer

- **GIVEN** a fake gh that records requests
- **WHEN** the adapter forks and opens a pull request
- **THEN** both calls came through the request layer

### Requirement: The repository policy is read before any write

The preflight SHALL read `viewerPermission`, `pullRequestCreationPolicy`, `hasPullRequestsEnabled` and `viewerCanCreateIssues` of the upstream with GraphQL, read-only, and decide from them whether a pull request, an issue only or nothing is possible.

**Decisions**: D296

#### Scenario: Both closed stops the flow

- **GIVEN** an upstream with pull requests and issues closed to the user
- **WHEN** the policy is read
- **THEN** the flow stops and says so

### Requirement: A fine-grained token gets a web hand-off

With a classic token, whose `X-Oauth-Scopes` header lists scopes, the flow SHALL use the API. With a token that cannot open a cross-fork pull request (a fine-grained token, expected 403 "Resource not accessible"; wave 0 verifies the facts) it SHALL fall back to a web hand-off: a prefilled compare URL that the user opens and clicks. The class of the token SHALL be read from `gh auth token` with `GH_HOST` set to the host of the upstream, whatever host the shell holds.

**Decisions**: D296, D1238

#### Scenario: A fine-grained token gets a compare URL

- **GIVEN** a fine-grained token
- **WHEN** the send is applied
- **THEN** Calmer prints a prefilled compare URL and makes no pull request call

#### Scenario: The shell host does not pick the token

- **GIVEN** a shell that exports `GH_HOST` for another host
- **WHEN** Calmer reads the class of the token
- **THEN** `gh auth token` runs with `GH_HOST=github.com`

### Requirement: An issue sends title and body only

Creating an issue SHALL send only the title and the body, because REST drops labels, assignees, type and fields without push access, and SHALL read the result back. An issue only needs no fork and no clone.

**Decisions**: D296

#### Scenario: The issue request carries no label

- **GIVEN** a prepared issue
- **WHEN** it is created
- **THEN** the request holds a title and a body and no label, assignee, type or field

### Requirement: The fork is made late under the user's login

The fork, the first public act, SHALL be made after a verified fix and after the user's yes, public, under the user's login, and only if missing. A fork whose name is taken by a non-fork repository SHALL be refused, and the fork's default branch SHALL never be touched.

**Decisions**: D296

#### Scenario: A taken fork name is refused

- **GIVEN** a repository of the user with the fork's name that is not a fork
- **WHEN** the fork is needed
- **THEN** the send is refused and nothing is pushed

### Requirement: A push waits for the fork and checks its parent

After `gh repo fork`, which is asynchronous, a push SHALL wait for the fork to be ready for a bounded time and SHALL check that the fork's `parent` is the upstream; a fork whose parent is not the upstream SHALL be refused. A rerun that finds the fork SHALL reuse it.

**Decisions**: D296, D311

#### Scenario: A fork of another parent is refused

- **GIVEN** a fork whose `parent` is not `ctxr-dev/calmer`
- **WHEN** `--apply` runs
- **THEN** it refuses before any push

### Requirement: Send pushes exactly the previewed commits and never forces

`contribute send --apply` SHALL run the push range and the push scan over exactly the commits that it pushes, and give each commit's added lines and message to `assertSendable`, the private-strings check and the identity check, before any push. It SHALL never force-push, and a non-fast-forward at the fork SHALL stop it.

**Decisions**: D451, D296

#### Scenario: A token in a commit message stops the push

- **GIVEN** a token seeded in a commit message
- **WHEN** `send --apply` runs
- **THEN** it stops with no push

#### Scenario: A non-fast-forward stops

- **GIVEN** a fork branch that is ahead
- **WHEN** `send --apply` pushes
- **THEN** it stops and does not force

### Requirement: The pull request names its head with the fork owner

The pull request SHALL be created with `head` `user:branch` and `maintainer_can_modify: true`, on the upstream, as a draft unless a complete green `check` record covers the head, with no labels. A head without the owner SHALL be impossible.

**Decisions**: D296

#### Scenario: The head carries the owner

- **GIVEN** a fake upstream
- **WHEN** the pull request is created
- **THEN** the request has `head` `user:branch` and the upstream refs are unchanged

### Requirement: Apply is resumable and idempotent by list endpoints

A crash after the push or between a POST and its record SHALL never make a second pull request or issue. The apply SHALL read back by the list endpoints `pulls?head=<login>:<branch>` and `issues?creator=<login>&since=`, never by search, and SHALL write the number to `contrib/<id>` as soon as the POST returns.

**Decisions**: D296, D311

#### Scenario: A crash after the push makes one pull request

- **GIVEN** a crash right after the push
- **WHEN** `--apply` is rerun
- **THEN** exactly one pull request exists

### Requirement: A plain git push from a managed clone is denied by git common dir

A plain `git push` whose git common dir is a managed clone SHALL be denied with a reason that names `calmer contribute send --apply`, whether it runs in the clone, in a contribution worktree or through `git -C`, and whatever `permissions.push` says. Every follow-up push after review comments SHALL go through `send --apply`. The deny SHALL be keyed on the common dir and not on the clone path alone.

**Decisions**: D451, D458

#### Scenario: A push from the worktree is denied

- **GIVEN** a contribution worktree and `git push fork HEAD`
- **WHEN** the hook judges it
- **THEN** it is denied with the reason that names `send --apply`

### Requirement: A plain git push is also denied by the identity of the remote

A plain `git push` whose push URL identity is the one that `state/scan/remotes/<repo-id>.json` holds for the `fork` remote of a managed clone SHALL be denied the same way, so a second clone of the fork made elsewhere is caught. A clone of another repository SHALL be judged as before. These checks run whatever the switches say.

**Decisions**: D462, D451

#### Scenario: A second clone of the fork is denied

- **GIVEN** a `git clone` of the fork in a temp folder
- **WHEN** `git push fork HEAD` runs there
- **THEN** the hook denies it with the reason that names `send --apply`

### Requirement: Codex gets a forbidden rule for send apply

On Codex, where a failed hook lets a call through, the rules file SHALL hold one `forbidden` prefix rule `calmer contribute send --apply`, exact because the CLI accepts `--apply <id>` only directly after `send`, and `send --apply` with no terminal SHALL be refused unless `decide` allows it.

**Decisions**: D451, D458

#### Scenario: The rules file holds the prefix rule

- **GIVEN** the Codex rules file Calmer writes
- **WHEN** its rules are read
- **THEN** one `forbidden` prefix rule names `calmer contribute send --apply`

### Requirement: Working files of a managed clone and a contribution worktree are not protected

The protected-path ask SHALL exempt the working files below a contribution worktree and below a managed clone, but not their `.git` entry or the client hook settings that a project folder holds, so that every edit in a worktree under the home does not ask.

**Decisions**: D584

#### Scenario: An edit in the worktree passes

- **GIVEN** a file below the contribution worktree
- **WHEN** an Edit is judged
- **THEN** it passes, while a write to the managed clone's `.git/config` still asks

### Requirement: The fork and the issue ask under the existing rows

`gh repo fork` and `gh issue create` SHALL ask under the generic-ask row and `calmer contribute send --apply <id>` under the fixed `--apply` row, with Codex denying with the terminal instruction, each as a fixture of an existing row so that the lock matrix does not grow.

**Decisions**: D296, D584

#### Scenario: The three forms ask

- **GIVEN** `gh repo fork`, `gh issue create` and `calmer contribute send --apply <id>`
- **WHEN** the hook judges each
- **THEN** each asks

### Requirement: The CLI form passes and a switch word in front of it is denied

`node <skill-dir>/scripts/calmer.mjs contribute send --apply <id>` SHALL pass the CLI exemption, while the same call with a leading `CALMER_HOME=`, `CALMER_SECRETS=` or `CALMER_GUARD=` word SHALL be denied on every client, so that the CLI that applies reads the hook's own home.

**Decisions**: D496, D538

#### Scenario: A leading home word is denied

- **GIVEN** `CALMER_HOME=/tmp/x node … contribute send --apply <id>`
- **WHEN** the hook judges it
- **THEN** it is denied

### Requirement: The maintainer checks an outside pull request with their own record

There is no CI, so nothing is approved there. The maintainer SHALL fetch the head with `git fetch origin pull/N/head`, run `npm run check` in a plain worktree for their own record, and merge with `npm run merge -- N`. A contributor's record SHALL never be trusted, and the diff of a first-time author or of a sensitive path SHALL be read first.

**Decisions**: D296

#### Scenario: The contributor's record is not trusted

- **GIVEN** a pull request that carries a contributor's `check` record
- **WHEN** the maintainer merges
- **THEN** the merge requires the maintainer's own record for the head

### Requirement: Outside pull requests that touch lock code are owner-merged

A pull request from outside that touches the lock or hook code SHALL be merged by the owner: `core/authority`, the guard assets, the client contract data, the launcher and the plugin hooks are on the owner-merge list, and so are the contribute core and its assets. An outside contribution is not checked by `prefix`, and the maintainer archives its OpenSpec change after the merge.

**Decisions**: D297, D584

#### Scenario: A lock change from outside makes merge exit 4

- **GIVEN** a fixture pull request that edits an authority file
- **WHEN** `npm run merge` runs
- **THEN** it exits 4

### Requirement: The repository carries the outside contribution files

The repository SHALL carry `CONTRIBUTING.md` (about 80 lines), `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/bug.yml` and `.github/ISSUE_TEMPLATE/config.yml`, `SECURITY.md` that names private vulnerability reporting, `docs/contribute.md` and `docs/dev/outside-pull-requests.md`. The owner SHALL enable private vulnerability reporting and keep pull request creation open and forking on.

**Decisions**: D296, D298

#### Scenario: SECURITY names private reporting

- **GIVEN** `SECURITY.md`
- **WHEN** it is read
- **THEN** it names private vulnerability reporting

### Requirement: Offline scenarios prove the flow against a fake upstream

The 14 offline scenarios and 6 mutants of the design SHALL pass in `npm test` and `npm run e2e` against a fake upstream (bare upstream and fork repositories, the fake gh handlers `forks`, `pulls-cross`, `search` and `repo-policy`, a temporary `CALMER_HOME`), and the real launchers SHALL deny the raw forms. The mutants: scan skipped, `origin` instead of `fork`, `--head` without owner, a preview that writes, AI line dropped, a failed search read as clean.

**Decisions**: D296

#### Scenario: The happy path leaves the upstream refs identical

- **GIVEN** a fake upstream and fork
- **WHEN** the happy path runs
- **THEN** the upstream refs are byte-identical and the pull request has `head=user:branch`
