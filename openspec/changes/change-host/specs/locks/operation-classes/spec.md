## Purpose

The GitHub operation data classifies every write that the hook can meet, so that the locks of the authority core match a GitHub mutation or endpoint by data and never by a guessed name. A generator refuses a schema dump that leaves a dangerous name unclassified, and a write that no row names asks.

## ADDED Requirements

### Requirement: Operation classes: every write operation has one class

The file operations.json SHALL be generated from the wave-0 GraphQL schema and REST dump, list every mutation and write endpoint, and classify each by hand as merge, `auto-merge`, commit, push, `pr`, always-deny, `admin` or `other`. The class `auto-merge` holds the forms that switch automatic merging on (`gh pr merge --auto` and `enablePullRequestAutoMerge`) and is judged under `permissions.auto_merge`, not under `permissions.merge`. An entry of the class `other` SHALL carry a one-line reason.

**Decisions**: D024, D196, D240

#### Scenario: An other entry without a reason fails

- **GIVEN** an entry classified `other` with no reason
- **WHEN** the classification test runs
- **THEN** it fails and names the entry

#### Scenario: Every dump entry has a class

- **GIVEN** the fetched dump and operations.json
- **WHEN** the hermetic suite runs
- **THEN** every write operation of the dump has a class

#### Scenario: Switching on automatic merge has its own class

- **GIVEN** `gh pr merge 5 --auto` and the GraphQL mutation `enablePullRequestAutoMerge`
- **WHEN** operations.json classifies them
- **THEN** both entries have the class `auto-merge` and neither has the class `merge`

### Requirement: Operation classes: the generator refuses an unclassified near-miss

The generator classify-operations.mjs SHALL exit 1 when the dump holds a merge-, commit- or push-like operation, or one whose name contains `PullRequest`, `Review`, `Comment`, `Thread`, `Branch` or `Issue`, that has no class. The hermetic suite SHALL show that near-miss names do not match a class by accident.

**Decisions**: D240

#### Scenario: A new review mutation has no class

- **GIVEN** a dump with a mutation whose name holds `Review` and no class row
- **WHEN** the generator runs
- **THEN** it exits 1 and names the mutation

### Requirement: Operation classes: text-carrying operations carry send

Every mutation or route with a text field SHALL have the class `send` or a one-line reason that it sends no user text, and an operation that posts user text SHALL carry `send` besides its lock class, so a `pr` step with a body is both. The generator SHALL exit 1 for a text field with neither.

**Decisions**: D311

#### Scenario: A pull-request comment is pr and send

- **GIVEN** the row for `addComment`
- **WHEN** the classes are read
- **THEN** the row holds `pr` and `send`

#### Scenario: A text field with no class fails

- **GIVEN** a route with a body field and neither `send` nor a reason
- **WHEN** the generator runs
- **THEN** it exits 1

#### Scenario: A text field below the top level is read

- **GIVEN** a GraphQL input or a REST body whose text sits below the top level, as `output.summary`, `files.{*}.content`, `tree.[].content` or a free-form `client_payload`, behind a nested input, a `$ref` or a list
- **WHEN** the generator reduces the dump
- **THEN** the path of that field is listed as text of the operation, and the operation carries `send` or a one-line reason that it sends no user text

#### Scenario: A call that posts nested text is scanned

- **GIVEN** `gh api` posting a check run, a gist, a workflow dispatch or a git blob with a seeded token in the text
- **WHEN** the hook judges the call
- **THEN** it is denied by the outbound scan with the secret reason, and no reason holds the token

#### Scenario: A gist or a release made by the gh commands is a send and keeps its lock answer

- **GIVEN** `gh gist create`, `gh gist edit`, `gh release create`, `gh release edit` and `gh release upload`, each with a seeded token in a file operand or in the notes
- **WHEN** the hook judges the call
- **THEN** the gist and release rows are `other` rows that carry `send`, the call is denied by the outbound scan with the secret reason ahead of the release ask on every client, and clean text keeps its own answer: a gist is allowed and a release still asks

### Requirement: Operation classes: every pull-request write is a pr step

Every write to a pull request that is not a merge, a push or an always-deny row SHALL be class `pr`. Update-branch (`gh pr update-branch`, `updatePullRequestBranch` and the REST update-branch route) SHALL be class `push`. A `gh issue` write SHALL count as `pr` when the number is a pull request or cannot be read.

**Decisions**: D240, D250

#### Scenario: Update-branch is a push

- **GIVEN** the rows for `updatePullRequestBranch` and `closePullRequest`
- **WHEN** their classes are read
- **THEN** the first is `push` and the second is `pr`

#### Scenario: An issue comment on a pull request number

- **GIVEN** `gh issue comment 5` where 5 is a pull request
- **WHEN** the call is classified
- **THEN** it is a `pr` step

### Requirement: Operation classes: merge, commit and push forms have their own classes

The GitHub forms of a merge (`gh pr merge`, `gh stack merge`, `mergePullRequest`, `mergeBranch`, `enqueuePullRequest`, the REST merge routes) SHALL be class merge. `createCommitOnBranch` and REST contents writes SHALL be commit, and `createRef`, `updateRef` and REST `git/refs` writes SHALL be push. A write aimed at the default branch SHALL also be merge class.

**Decisions**: D024, D136, D196

#### Scenario: The GraphQL merge forms are merge class

- **GIVEN** `mergePullRequest`, `mergeBranch` and `enqueuePullRequest`
- **WHEN** their classes are read
- **THEN** all three are merge

### Requirement: Operation classes: approving a review, dismissing it and editing a comment are always-deny

The rows for approving or dismissing a review (`gh pr review --approve`, an approving review in REST or GraphQL, `dismissPullRequestReview`) and for editing or deleting a comment SHALL be always-deny in the data. A card, a key and `scoped` SHALL change nothing for them.

**Decisions**: D240

#### Scenario: An approving review is always-deny

- **GIVEN** a REST review creation with `event` `APPROVE`
- **WHEN** it is classified
- **THEN** the class is always-deny

#### Scenario: A comment delete is always-deny

- **GIVEN** `deleteIssueComment`
- **WHEN** it is classified
- **THEN** the class is always-deny

### Requirement: Operation classes: a direct thread resolve is a fixed ask

`resolveReviewThread` and `unresolveReviewThread` called by the agent SHALL be a fixed ask: no card and no `scoped` answer changes it, and a `permissions.pr` of `never` still denies. `calmer pr round` SHALL be the one path that closes threads without that question.

**Decisions**: D237, D240

#### Scenario: A scoped answer does not allow a resolve

- **GIVEN** `permissions.pr` set to `scoped`
- **WHEN** the agent runs `resolveReviewThread` through `gh api graphql`
- **THEN** the decision is ask

### Requirement: Operation classes: the admin class asks under every authority value

Writes to rulesets, branch protection, environments, deployment approvals and repository settings, in their GraphQL, REST and `gh` forms, SHALL be class `admin` and ask under every authority value, in a repository that is not set up as well, because the class reads no setting. Codex denies with the terminal instruction.

**Decisions**: D456, D462

#### Scenario: A ruleset update asks with every key scoped

- **GIVEN** a global file that holds every key as `scoped`
- **WHEN** the agent runs `gh api -X PUT` on a ruleset
- **THEN** the decision is ask, also in a repository that is not set up

### Requirement: Operation classes: the forms that remove the server barrier are always-deny

An agent call that approves a pending deployment, deletes a ruleset or a branch protection, or switches a ruleset off (`enforcement` `disabled` or `evaluate`) SHALL be always-deny in the data on every client. Every other `admin` write SHALL still ask.

**Decisions**: D456, D462

#### Scenario: Deleting a ruleset is denied

- **GIVEN** an inline `gh api graphql` body with `deleteRepositoryRuleset`
- **WHEN** it is classified
- **THEN** the class is always-deny

#### Scenario: A settings write only asks

- **GIVEN** a repository settings update
- **WHEN** it is classified
- **THEN** the class is `admin` and the decision is ask

### Requirement: Operation classes: the generator refuses other for administration names

The generator SHALL exit 1 when an operation whose name contains `Ruleset`, `Protection`, `Environment`, `Deployment` or `Repository` is classified `other`, so an inline `deleteRepositoryRuleset` can no longer remove the tag rulesets unasked.

**Decisions**: D456

#### Scenario: A ruleset mutation classified other fails

- **GIVEN** a mutation named `deleteRepositoryRuleset` classified `other`
- **WHEN** the generator runs
- **THEN** it exits 1

### Requirement: Operation classes: an operation that no row names asks

A write-class operation that no data row names, such as a mutation added after the dump, SHALL ask and never allow. The same holds for `gh api` writes, for an MCP write tool and for a made-up mutation name.

**Decisions**: D240

#### Scenario: A made-up mutation asks

- **GIVEN** a GraphQL call with a mutation name that no row holds
- **WHEN** it is judged
- **THEN** the decision is ask

### Requirement: Operation classes: guardPatterns is static and host-independent

`provider.guardPatterns()` SHALL be static and host-independent, and every registered provider's operation data SHALL be loaded before any repository is resolved, because patterns match first. The hook path SHALL never build a provider.

**Decisions**: D196, D311

#### Scenario: Patterns load without a repository

- **GIVEN** a hook call from a folder that is no repository
- **WHEN** the hook matches `gh pr merge 5`
- **THEN** it matches with the loaded data and builds no provider

### Requirement: Operation classes: the guard data is regenerated with no diff

The generator runner SHALL regenerate the fallback list and the guard data from the operation data, and a test SHALL fail on any difference. `calmer drift` SHALL run the same classification check against the live schema.

**Decisions**: D191, D311

#### Scenario: A stale generated file fails

- **GIVEN** a generated guard file edited by hand
- **WHEN** the generator runner's test runs
- **THEN** it fails on the difference

### Requirement: The rows that close, reopen or merge are send rows
The rows `gh-issue-close`, `gh-issue-reopen`, `gh-pr-close`, `gh-pr-reopen`, `gh-pr-merge` and `gh-pr-merge-auto` SHALL carry `send: true` in `classes.json` and `operations.json`, so the comment, subject and body text of those calls is scanned like any other send.

**Decisions**: D1091

#### Scenario: A seeded token in the comment of a close is denied
- **GIVEN** `gh issue close 7 -c "<seeded token>"`, `gh pr close 7 -c "<seeded token>"` or `gh pr merge 7 --auto -b "<seeded token>"`
- **WHEN** the hook judges it on Claude, Codex or OMP
- **THEN** it is denied with the send-secret reason
