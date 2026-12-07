## Purpose

The GitHub change host is the one provider of pull-request facts and writes behind the neutral change-host port. It maps GitHub's words to neutral values with data, builds reference links and reads scope facts, so core code never names GitHub and a second host adds one mapping file and inherits the rest.

## ADDED Requirements

### Requirement: Change host: the GitHub provider implements the neutral port

The GitHub provider SHALL implement the optional `changeHost` capabilities `snapshot`, `merge`, `requestReviews`, `reply`, `resolveThread`, `rerunChecks`, `checks`, `queue` and `refUrl`, and core code SHALL never import it. A `FakeProvider` drives every core test; the fake `gh` serves provider tests only.

**Decisions**: D036, D222

#### Scenario: Core never imports the GitHub provider

- **GIVEN** the sources of the core folders
- **WHEN** the import-rule test runs
- **THEN** it finds no import of a GitHub provider module in them

#### Scenario: A provider test uses the fake gh

- **GIVEN** a provider test for `merge`
- **WHEN** it runs
- **THEN** it talks to the fake `gh` and never to the network

### Requirement: Change host: the host of the repository picks the provider

`github.com` SHALL get the GitHub provider and every other host none, and `status` SHALL say "GitHub features are off here: this project is on <host>". The global key `provider.github.hosts` (default `github.com`) lets a GitHub Enterprise host opt in, and `doctor` SHALL then probe that host's capabilities and turn each missing one off with the reason.

**Decisions**: D204

#### Scenario: Another host gets no provider

- **GIVEN** a repository whose origin is on a host that is not in `provider.github.hosts`
- **WHEN** `status` runs
- **THEN** it prints "GitHub features are off here: this project is on <host>" and makes no `gh` call

#### Scenario: An opted-in host loses a missing capability

- **GIVEN** an opted-in host whose probe finds no merge queue
- **WHEN** `doctor` runs
- **THEN** it turns the queue capability off and prints the reason

### Requirement: Change host: a mapping file turns GitHub words into neutral values

The file mapping.json SHALL map every value of a GitHub enum fetched in wave 0 to a neutral one: BLOCKED to blocked, DIRTY to conflicts, `action_required` to needs_action, a `[bot]` login to the kind bot and `run_attempt` to `attempt`. A value with no mapping SHALL fail the mapping test, so `outcomes`, `attention` and `round` never see a GitHub word.

**Decisions**: D036, D240

#### Scenario: Every fetched value maps

- **GIVEN** the enum values that wave 0 fetched
- **WHEN** the mapping test runs
- **THEN** each value has a neutral value in mapping.json

#### Scenario: An unmapped value fails

- **GIVEN** a fixture value that mapping.json does not hold
- **WHEN** the mapping test runs
- **THEN** it fails and names the value

### Requirement: Change host: the failure class comes from the conclusion

A check whose conclusion is `timed_out`, `cancelled` or a lost runner SHALL get the failure class infra, and any other failure, a startup failure included, SHALL get the class test. The class never comes from the check's name.

**Decisions**: D240

#### Scenario: A lost runner is infrastructure

- **GIVEN** a check that ended because its runner was lost
- **WHEN** the snapshot is built
- **THEN** the check has the failure class infra

#### Scenario: A startup failure is a test failure

- **GIVEN** a check with a startup failure
- **WHEN** the snapshot is built
- **THEN** the check has the failure class test

### Requirement: Change host: refUrl builds the four link forms

`changeHost.refUrl({kind, …})` SHALL return `https://<host>/<owner>/<repo>/commit/<sha>` for a commit, `…/blob/<sha>/<path>#L<line>` for a file and line, `…/pull/<n>` for a pull request and `…/issues/<n>` for an issue, so that every reference in posted text is a link and never bare text.

**Decisions**: D251

#### Scenario: The four kinds build their links

- **GIVEN** a commit, a file with a line, a pull request and an issue of one repository
- **WHEN** `refUrl` runs for each kind
- **THEN** it returns the four addresses of that repository on its host

### Requirement: Change host: scope facts are one bounded read

`scopeFacts()` SHALL tell a pull request from an issue and from an unreadable number in one read of at most 30 s, and return the head branch, the head repository and the author of a pull request. A read that fails or runs out of time SHALL leave the lock decision to ask.

**Decisions**: D136, D250

#### Scenario: A number is told apart

- **GIVEN** a pull request number, an issue number and a number that cannot be read
- **WHEN** `scopeFacts()` runs for each
- **THEN** it answers pull request, issue and unreadable within 30 s each

#### Scenario: A failed read asks

- **GIVEN** a provider whose scope read times out
- **WHEN** the hook asks for the facts
- **THEN** the answer carries no facts and the decision is ask

### Requirement: Change host: the review writes pass the adapter contract

The writes `reply`, `resolveThread` and `rerunChecks` SHALL pass the adapter contract suite. The fake `gh` SHALL fail any test that calls `dismissPullRequestReview`, an approving review, a force-push or `--allow-empty`.

**Decisions**: D240

#### Scenario: The three writes pass the suite

- **GIVEN** the adapter contract suite and the GitHub provider
- **WHEN** the suite runs
- **THEN** `reply`, `resolveThread` and `rerunChecks` pass

#### Scenario: A forbidden call fails the test

- **GIVEN** a test that makes the provider dismiss a review
- **WHEN** the fake `gh` receives the call
- **THEN** the test fails

### Requirement: Change host: pull-request checks read only the neutral snapshot

`calmer pr check [<n>]` SHALL run the size check, the title lint and the merge readiness over the neutral `ChangeSnapshot` and the working diff, and SHALL read nothing from GitHub in any other way. With no number it SHALL judge the working diff before a pull request exists.

**Decisions**: D036, D222

#### Scenario: A check runs on a fake snapshot

- **GIVEN** a `FakeProvider` snapshot and no GitHub access
- **WHEN** `calmer pr check 12` runs
- **THEN** it prints its findings from that snapshot

### Requirement: Change host: its registry topics, sinks and checks are found by file name

The pull-request and transparency keys SHALL live in the registry topics `pull-requests` and `transparency`, the sink modes in the sinks file change-host.json, and the doctor and validate-release checks in files named change-host.mjs, all found by file name with no list to edit.

**Decisions**: D324

#### Scenario: A new file is found without a list

- **GIVEN** the doctor check file change-host.mjs and no list that names it
- **WHEN** `doctor` runs
- **THEN** the check runs

### Requirement: Change host: the pull request of a branch is found also when it comes from a fork

`pullFor({ branch })` SHALL find the pull request whose head branch is the given branch in the repository that the provider serves, in the state open, closed or merged. A pull request whose head is in a fork SHALL count only when the viewer wrote it, so that the pull request of a contribution to Calmer is found and a stranger's branch of the same name is not.

**Decisions**: D861

#### Scenario: The pull request of a contribution is found

- **GIVEN** a pull request from a fork of the viewer for the branch `fix/fix-1`
- **WHEN** `pullFor({ branch: "fix/fix-1" })` runs
- **THEN** it answers that pull request with its number, its state and the viewer as its author

#### Scenario: A stranger's pull request of the same branch name is not found

- **GIVEN** a pull request from a fork for the branch `fix/fix-1` that someone other than the viewer wrote
- **WHEN** `pullFor({ branch: "fix/fix-1" })` runs
- **THEN** it answers none
