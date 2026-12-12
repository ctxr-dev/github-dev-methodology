## Purpose

The neutral core talks to hosts and clients only through ports: a provider with optional capabilities, a separate upstream port for contributing, a client adapter, and one composition root that builds the context. This capability fixes the shape of those ports and of the neutral change snapshot, so that no core code names GitHub or a client.

## ADDED Requirements

### Requirement: The provider port is neutral and every capability is optional

Core SHALL reach a host only through `Provider{id, capabilities, changeHost, workItems, governance, probes(), contracts(), guardPatterns(), scopeFacts()}`. `changeHost` holds `snapshot, merge, requestReviews, reply, resolveThread, rerunChecks, checks, queue, refUrl`; `workItems` holds `get, list, create, claim`. Every capability SHALL be optional, the work-item store and the change host SHALL be separate, and core code SHALL never name a provider.

**Decisions**: D036, D222

#### Scenario: A provider offers only some capabilities

- **GIVEN** a provider that has `workItems` and no `changeHost`
- **WHEN** core asks for `changeHost.merge`
- **THEN** the capability reads as absent and no host call is made

#### Scenario: Core never imports a provider

- **GIVEN** every file of the neutral core
- **WHEN** the import-rule test runs
- **THEN** no file imports a GitHub module

### Requirement: A store may carry optional tools

A change host MAY carry the optional tools `readText`, `pullFor` and `openPullsOfMine` (`CHANGE_HOST_TOOLS`) and a work-item store the optional tools of `WORK_ITEM_TOOLS`. The provider shape check SHALL accept a member of either list for its own store, SHALL refuse any other member, and SHALL NOT require a tool.

**Decisions**: D036, D222

#### Scenario: A change host carries readText

- **GIVEN** a provider whose `changeHost` holds `readText` and nothing else
- **WHEN** the provider shape check runs
- **THEN** it passes, and `readText` on `workItems` is refused

#### Scenario: A work-item store carries the optional tools

- **GIVEN** a provider whose `workItems` holds the four methods and `syncPlan`
- **WHEN** the provider shape check runs
- **THEN** it passes, and a member on neither list is still refused

### Requirement: Test doubles stand in for every port

A `FakeProvider`, a `FakeUpstream` and a `FakeClient` SHALL drive every core test. The fake `gh` SHALL serve provider tests and end-to-end tests only.

**Decisions**: D036, D222

#### Scenario: A core test needs no fake gh

- **GIVEN** a core test on the `branches-only` profile with a `FakeProvider`
- **WHEN** it runs
- **THEN** it passes and the fake `gh` records 0 invocations

### Requirement: ChangeSnapshot is the one neutral change fact model

A provider SHALL return `ChangeSnapshot{id, headSha, headPushedAt, viewerPermission, draft, ci, checks, reviews, threads, requested, decision, mergeState, queue, history, author, updatedAt}`, and `status`, `pr watch`, reviewer outcomes, merge scope, cleanup evidence and `adopt` SHALL read this model only. Every `author`, `lastAuthor` and `who` SHALL be a `Person{id, login, kind, association, writeAccess}`.

**Decisions**: D036, D222

#### Scenario: The snapshot validates against its frozen schema

- **GIVEN** a snapshot fixture in `tests/fixtures/contracts/`
- **WHEN** it is validated against the frozen snapshot schema
- **THEN** it passes, and a snapshot with a missing `headPushedAt` or a `Person` with no `kind` fails

#### Scenario: Consumers read the snapshot only

- **GIVEN** `status` and the reviewer outcomes
- **WHEN** their inputs are traced
- **THEN** each reads facts from the snapshot and none calls a host

#### Scenario: viewerPermission is the permission of the signed-in login

- **GIVEN** a snapshot of a change
- **WHEN** its `viewerPermission` is read
- **THEN** it is the permission of the signed-in login on that change, one of the neutral `viewerPermission` values

### Requirement: Snapshot values come from neutral enums

Every value in a `ChangeSnapshot` SHALL come from a neutral enum frozen in the fixtures of `tests/fixtures/contracts/`: person kind, review state, check state and result, failure class, merge state and decision. A provider SHALL map its own words onto them with data it owns, so that `core/outcomes`, `attention` and `round` never see a host's words and a second host adds one mapping file.

**Decisions**: D036, D222

#### Scenario: A host word is mapped by data

- **GIVEN** the GitHub merge state BLOCKED, the check conclusion `action_required` and a `[bot]` login
- **WHEN** the provider fills the snapshot
- **THEN** they read as blocked, needs_action and the kind bot

#### Scenario: A failure is classed by cause

- **GIVEN** checks that ended `timed_out`, `cancelled` or on a lost runner, and a check that failed at startup
- **WHEN** the provider fills `failureClass`
- **THEN** the first three read infra and the last reads test

### Requirement: refUrl returns a web address for every reference

`changeHost.refUrl({kind, …})` SHALL return the host's web address for a commit, a file with a line, a pull request or an issue, so that every reference in posted text is a link.

**Decisions**: D036

#### Scenario: GitHub builds the four link forms

- **GIVEN** a GitHub provider for `github.com/o/r`
- **WHEN** `refUrl` is called for a commit, a file and line, a pull request and an issue
- **THEN** it returns `https://github.com/o/r/commit/<sha>`, `…/blob/<sha>/<path>#L<line>`, `…/pull/<n>` and `…/issues/<n>`

### Requirement: guardPatterns is static and host-independent

`guardPatterns()` SHALL be static and host-independent, because patterns are matched before any repo is resolved. Core SHALL load the data of every registered provider up front.

**Decisions**: D036, D222

#### Scenario: Patterns load before a repo is known

- **GIVEN** a hook call with no resolved repository
- **WHEN** the guard matches the call
- **THEN** it uses the patterns of every registered provider and builds no provider

### Requirement: Upstream is a separate optional port

`Upstream{viewer, repoPolicy, fork, push, createPull, createIssue, search}` SHALL be a port apart from `Provider` and SHALL serve only `core/contribute`. `bootstrap` SHALL build `ctx.upstream` for the fixed target `github.com/ctxr-dev/calmer` from the user's GitHub credentials and never from the current repository's remote. `FakeUpstream` SHALL stub it.

**Decisions**: D331, D639

#### Scenario: Contribute works where the repository has no GitHub

- **GIVEN** a repository with no origin, one on another host, and one on the `branches-only` profile
- **WHEN** the `contribute` fixture runs in each
- **THEN** `ctx.upstream` exists in each, and the fixture passes before wave 1 freezes the ports

### Requirement: The client port carries every client fact

`ClientAdapter{id, detect(env, payload), version(), floors, questionLimits, shellKeepsCwd, payloadCwdFollows, sessionStartShape, denyForm}` SHALL be implemented per client and injected by `bootstrap` as `ctx.clients`. Core SHALL read client facts only through it: floors, `denyForm` (`exit2`, `json` or `none`), the canary in `doctor`, hook wiring, question limits, the SessionStart shape, and the client identity in `decide({client})` and in a registry `requires: codex`.

**Decisions**: D222, D342

#### Scenario: A core test drives a client

- **GIVEN** a `FakeClient` with `denyForm` `json`
- **WHEN** core asks for the deny form
- **THEN** it reads `json` from the adapter and from nothing else

### Requirement: The adapter freezes the measured client facts

Each adapter SHALL hold `denyForm`, the result and failed-call events, whether each can replace the text, `askTextMax`, `askLinesMax`, `testedUpTo`, `shellKeepsCwd` and `payloadCwdFollows`, frozen from the signed exit table of wave 0: Claude true and true, Codex false and false, OMP false and false. A repo-rule test SHALL require each adapter to equal its row of that table, and the launcher and wrapper tests SHALL read the facts from the adapter.

**Decisions**: D342, D665

#### Scenario: An adapter differs from the signed table

- **GIVEN** an adapter whose `denyForm` differs from its row of the exit table
- **WHEN** the repo-rule test runs
- **THEN** it fails and names the client

#### Scenario: Codex keeps no working folder

- **GIVEN** the Codex adapter (wave-0 fixture tests/fixtures/live/clients/codex-hooks.json and the adapter-facts table of tests/fixtures/live/exit-table.md)
- **WHEN** core reads `shellKeepsCwd` and `payloadCwdFollows`
- **THEN** both are false, and a `FakeClient` reads the same two fields through the port

### Requirement: The composition root builds the context once

`bootstrap` SHALL build `ctx` once per run, after phase 1 of `resolve`: the change host from the host of the repo, the work-item store from `tracker.kind`, the two chosen separately, and the clients from their adapters. `ctx.contextPack` SHALL be an optional capability like evidence and claims, and `work` SHALL print lease lines only until the context-pack slice lands.

**Decisions**: D222, D036

#### Scenario: The two stores are chosen apart

- **GIVEN** a repo on `github.com` with `tracker.kind` `other`
- **WHEN** `bootstrap` builds `ctx`
- **THEN** `ctx` holds the GitHub change host and no GitHub work-item store

### Requirement: The composition root exports the production registry and hands one transport to it

`bootstrap` SHALL export the production registry, whose two entries are the GitHub change host and the GitHub work-item store, and `buildContext` SHALL hand one transport to every entry it creates, so that no client and no command imports a provider file. The transport SHALL be built on its first call and not before.

**Decisions**: D222, D036

#### Scenario: One transport serves both entries

- **GIVEN** a change host entry, a work-item store entry and one transport that has made no call
- **WHEN** `bootstrap` builds `ctx`
- **THEN** both entries were created with that same transport and with the identity of the repo, and no process has run

### Requirement: The dispatcher gives every command a production context

When calmer.mjs is started as a program, the dispatcher SHALL await the context factory `productionContext` that `bootstrap` exports and SHALL pass its result to every command. The context SHALL carry `output`, `flags`, `args`, `env` and `cwd` as plain fields, and `identity`, `profile`, `resolution`, `config`, `changeHost`, `workItems`, `providerOff`, `probes`, `requires`, `accountHome`, `clients`, `client`, `upstream`, `facts` and `contextPack` as composed fields.

**Decisions**: D222, D036

#### Scenario: A command gets a real change host

- **GIVEN** a repository with an origin on `github.com`, an active repository layer with the profile `solo`, and the fake `gh`
- **WHEN** `calmer merge 5 --json` runs through the dispatcher
- **THEN** the fake `gh` records one `Snapshot` call for `acme/widgets#5`, and the answer does not say that the profile has no change host

### Requirement: Composed fields are built on first use and left out of a copy

The composed fields SHALL be non-enumerable. `identity`, `profile`, `resolution`, `changeHost`, `workItems`, `providerOff`, `probes`, `requires` and `accountHome` SHALL build on first read and keep the result. `config` and `contextPack` SHALL be functions that compose the repository when first called. Nothing SHALL be read or moved before a field is used. A copy `{...ctx, home}` SHALL hold the plain fields only.

**Decisions**: D222, D036

#### Scenario: A copy of the context leaves the composed fields out

- **GIVEN** a production context
- **WHEN** a helper builds `{...ctx, home}`
- **THEN** the copy holds `output`, `flags`, `args`, `env`, `cwd` and `home`, so the helper computes its own identity afresh

#### Scenario: A layer is not read before a field needs it

- **GIVEN** a repository layer that is not JSON
- **WHEN** a command reads `ctx.cwd`, `ctx.identity` and then `ctx.changeHost`
- **THEN** the first two answer and the file is not touched, and the third fails with "is not valid JSON" and the path of the moved file

### Requirement: A local identity names its folder as the file system stores it

The local identity of a repository with no origin SHALL hash the real path of the folder it identifies in the letter case that the file system stores, so one folder reached under two spellings is one local identity where the file system ignores letter case. Where the file system keeps letter case, two spellings are two folders and have two local identities.

**Decisions**: D951

#### Scenario: One folder in two spellings is one local identity

- **GIVEN** a folder `Work` that holds a repository with no origin, on a file system that ignores letter case
- **WHEN** the local identity is resolved from the path `Work` and from the path `work`
- **THEN** the two identities are the same

### Requirement: The identity and the provider come from the working directory

`identity` SHALL come from the git remote of `cwd` and SHALL be `null`, never an error, when it cannot be read. A folder that is no repository and a repository that is not set up, with no repository layer or `active` false, SHALL compose as `branches-only` with no change host, no work-item store and no call to the host. The tracker kind SHALL be the one a layer names, else the tracker of the profile.

**Decisions**: D222, D036

#### Scenario: A repository that is not set up is silent

- **GIVEN** a repository with an origin on `github.com` and no repository layer
- **WHEN** `calmer merge 5` and `calmer pr check 5` run through the dispatcher
- **THEN** both say that there is no change host, and the fake `gh` records 0 invocations

#### Scenario: A command that needs no repository needs no repository

- **GIVEN** a folder that is no git repository and no `gh` on the path
- **WHEN** `calmer --help` and `calmer config explain tracker.kind` run as a program
- **THEN** both answer as they answer with no production context, and `identity` is `null`

### Requirement: The identity of a repository is lower case

The host, the owner and the repository of the identity SHALL be lower case whatever the case of the remote URL, because the host reads owner and repository names without regard to case. So two spellings of one remote name one repository layer, one lease chain folder and one worktrees folder. A folder that an earlier build made with capitals is not migrated: its owner renames the folder and the stamp by hand.

**Decisions**: D950

#### Scenario: Two spellings of one remote are one repository

- **GIVEN** two clones of one repository whose origins are `git@github.com:Acme/Shop.git` and `https://github.com/acme/shop`
- **WHEN** the identity of each clone is made
- **THEN** both are the host `github.com`, the owner `acme` and the repository `shop`, and both name one repository layer, one lease chain folder and one worktrees folder

### Requirement: Every spelling of github.com is one host, and the old repository name is the upstream too

The identity of a remote SHALL name the host that git and gh reach: a user, a port, a trailing dot and any name under `github.com` (such as `www` or `ssh`) fold to `github.com`, and a path is read after its escapes are decoded. The upstream SHALL be `github.com/ctxr-dev/calmer` and the repository name before the rename, on any spelling of the host.

**Decisions**: D1204

#### Scenario: A remote on ssh.github.com is the repository on github.com

- **GIVEN** the remotes `ssh://git@ssh.github.com:443/Acme/Shop.git`, `https://www.github.com/acme/shop` and `git@github.com:acme/shop.git`
- **WHEN** the identity of each is made, and `ctxr-dev/calmer` on `www.github.com` is tested as the upstream
- **THEN** all three are the host `github.com`, the owner `acme` and the repository `shop`, and the test answers true

### Requirement: The effective config is resolved with what was built, and a broken layer fails only what needs it

`config(key)` SHALL answer the structural keys from phase 1, so `tracker.kind` is the tracker of the profile when no layer names one, and every other key from phase 2 with the capabilities that the built provider offers and the profile uses. An unknown key SHALL throw naming it. A layer that cannot be read, or a profile that does not exist, SHALL fail each field that needs it, and `identity`, `clients`, `upstream` and `cwd` SHALL stay readable.

**Decisions**: D222, D169

#### Scenario: An unknown profile names itself

- **GIVEN** an active repository layer with the profile `gone-flow`
- **WHEN** a command reads `ctx.changeHost` or calls `ctx.config("profile")`
- **THEN** each fails with "the profile gone-flow is not a built-in or custom profile", and `ctx.identity` still answers

### Requirement: The context pack is built from the context

`contextPack(request)` SHALL be `createContextPack({config, workItems, permissionOf})`, where `config` is that reader, `workItems` is the store of the context or `null`, and `permissionOf` reads the collaborator permission of a login through the transport of the context, or is `null` with no provider. It SHALL answer `null`, and send nothing, where the repository is not set up or the tracker is not GitHub.

**Decisions**: D222, D036

#### Scenario: The pack reads the issue through the work items

- **GIVEN** an active repository on the profile `solo` and the fake `gh`
- **WHEN** `ctx.contextPack({key: "42"})` is called
- **THEN** the fake `gh` records one `WorkItemsReadback` call for `acme/widgets#42`

#### Scenario: The pack asks the host who may write

- **GIVEN** a work-item store that returns issue 42 with the author `octo`
- **WHEN** `ctx.contextPack({key: "42"})` is called
- **THEN** the fake `gh` records one `GET` of the collaborator permission of `octo` on `acme/widgets`

### Requirement: The production upstream is the GitHub adapter, built on its first call

`ctx.upstream` SHALL pass the upstream port check and SHALL build the GitHub adapter for `github.com/ctxr-dev/calmer` on its first call, with a transport of its own for `github.com` that is made from the account home, the atomic writer and `assertSendable`, whatever the host or the remote of the current repository. Building the context SHALL make no call. On a machine that is not set up every method SHALL reject with the sentence "calmer is not set up on this machine: run calmer init".

**Decisions**: D222, D036, D331

#### Scenario: Nothing is called until the upstream is used

- **GIVEN** a production context and the fake `gh`
- **WHEN** the context is built and `ctx.upstream` is read
- **THEN** the fake `gh` records 0 invocations

#### Scenario: The first call reaches github.com

- **GIVEN** a repository on another host and the fake `gh`
- **WHEN** `ctx.upstream.repoPolicy()` is called
- **THEN** the fake `gh` records one GraphQL call with no `--hostname`

#### Scenario: A machine that is not set up refuses

- **GIVEN** a machine with no home
- **WHEN** any method of `ctx.upstream` is called
- **THEN** it rejects with that sentence and the fake `gh` records 0 invocations

### Requirement: Registry keys gate on capability names

A registry key SHALL carry `requires` in capability names: `change-host`, `work-items` or the id of a client such as `codex`. The composed context SHALL supply the capabilities of the profile and the id of the detected client. A key whose requirement fails SHALL resolve to inert with a reason and its question SHALL be skipped. With no capability in use there SHALL be no probe, so on `branches-only` no GitHub probe runs.

**Decisions**: D193, D575, D169, D849, D881

#### Scenario: No capability means no GitHub call

- **GIVEN** the `branches-only` profile and the fake `gh`
- **WHEN** `status` and `drift` run
- **THEN** the fake `gh` records 0 invocations

#### Scenario: A key that requires a client id follows the detected client

- **GIVEN** a registry key that requires `codex` and a layer that sets it
- **WHEN** the key is read under a Codex session, under a Claude session and under no client
- **THEN** it resolves to the layer value under Codex and to its default under the other two

#### Scenario: The tool reads on a profile with no GitHub reach no GitHub

- **GIVEN** the `branches-only` profile and the fake `gh`
- **WHEN** `doctor` and `drift check` run
- **THEN** the fake `gh` records only reads of the tool itself (its version, its help text and the token class) and no call that reaches GitHub

#### Scenario: A failed requirement is inert with a reason

- **GIVEN** a key that requires `change-host` on a profile with none
- **WHEN** the key is resolved
- **THEN** it is inert and carries the reason

### Requirement: The hook path builds no provider

The hook path SHALL need phase 1 of `resolve` and the static pattern data only. It SHALL never build a provider and never touch the network, except for the scope facts of a lock decision under `scoped`: that one bounded read SHALL build the provider of the host of the repo from the production registry, with a transport that is built on its first call.

**Decisions**: D222, D208

#### Scenario: A hook call makes no network call

- **GIVEN** a hook call on a configured repo with the network blocked
- **WHEN** the hook decides
- **THEN** it answers from phase 1 and the pattern data

#### Scenario: The scope facts build the provider of the host once

- **GIVEN** a registry whose host entry owns `github.com` and a hook call in a repo on that host
- **WHEN** the lock decision reads the scope facts
- **THEN** the provider of that entry is created once with the one transport, and a repo on an unlisted host gets no scope facts

### Requirement: The adapter contract suite runs per provider

One adapter contract suite SHALL run against every provider, the fake one included, so that a second host passes the same cases.

**Decisions**: D036

#### Scenario: A second provider reuses the suite

- **GIVEN** a new provider that has a mapping file
- **WHEN** the contract suite runs against it
- **THEN** it runs the same cases as for GitHub

### Requirement: Only github.com gets the GitHub provider by default

`github.com` SHALL get the GitHub provider and every other host none, and `status` SHALL say "GitHub features are off here: this project is on <host>". The global key `provider.github.hosts` (default `[github.com]`) SHALL let a GitHub Enterprise host opt in; `doctor` then probes that host's capabilities and turns each missing one off with the reason. Nothing is assumed about Enterprise Server.

**Decisions**: D204

#### Scenario: An unlisted host has no provider

- **GIVEN** a repo whose origin is on `git.example.com`
- **WHEN** `status` runs
- **THEN** it prints "GitHub features are off here: this project is on git.example.com"

#### Scenario: An opted-in host is probed

- **GIVEN** `provider.github.hosts` lists `git.example.com`
- **WHEN** `doctor` runs there
- **THEN** it probes issue types and fields, `merge-async`, stacks and rulesets and turns off each missing one with its reason
