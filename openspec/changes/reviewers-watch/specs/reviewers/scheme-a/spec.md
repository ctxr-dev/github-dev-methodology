## Purpose

Reviewer scheme A decides who is asked to review a pull request and when. The methodology fixes the review process and configuration names the reviewers; Calmer observes first, adds only the gap, works with CODEOWNERS and team auto-assignment and never removes, replaces or dismisses a request.

## ADDED Requirements

### Requirement: Scheme A: reviewers are configuration and the process is fixed

`review.reviewers` SHALL be a named map `{kind, who, id, when, rules}` with the kinds human, team and bot in v2.0.0, set at the org layer by default and overridden per repository. `rules` SHALL hold only overrides of the review rules that the registry marks `per_reviewer` (round cap, severity mapping, blocking or advisory, timeout); every other review rule is fixed.

**Decisions**: D107, D121, D163

#### Scenario: A fixed rule cannot be overridden

- **GIVEN** a reviewer whose `rules` names a rule that is not `per_reviewer`
- **WHEN** the config is resolved
- **THEN** the entry is refused and names the rule

#### Scenario: Only the v2.0.0 kinds are offered

- **GIVEN** the reviewer question
- **WHEN** it lists the kinds
- **THEN** it offers human, team and bot

### Requirement: Scheme A: any layer may name people to always request

Init SHALL suggest reviewers seen in the last 30 pull requests, and any layer SHALL be able to name people to always request. The reviewer map SHALL live in the registry topic `review-people`.

**Decisions**: D121

#### Scenario: A repo layer names a lead

- **GIVEN** a repo layer that names a person with `when` `always`
- **WHEN** the reviewers are planned for a ready pull request
- **THEN** that person is in the request

### Requirement: Scheme A: nobody is requested while the pull request is a draft

While a pull request is a draft and `draft_first` is on, Calmer SHALL request no reviewer. `calmer pr request-reviews <pr> --ready` SHALL run `markPullRequestReadyForReview` before it requests.

**Decisions**: D025, D121

#### Scenario: A request on a draft

- **GIVEN** a draft pull request and `draft_first` on
- **WHEN** `calmer pr request-reviews` runs without `--ready`
- **THEN** it requests nobody

#### Scenario: Ready first

- **GIVEN** the same pull request
- **WHEN** it runs with `--ready`
- **THEN** the pull request is marked ready before any request

### Requirement: Scheme A: on ready, observe once and add only the gap

On ready Calmer SHALL wait `settle_seconds` (20; 0 when no native source is on), observe once (current requests, timeline requests since ready, reviews on the head, non-author assignees, the author), and then request only the gap with `requestReviewsByLogin {userLogins, botLogins, teamSlugs, union: true}`.

**Decisions**: D133

#### Scenario: A code owner arrives after ready

- **GIVEN** a code owner that GitHub adds 1 s after ready
- **WHEN** Calmer observes after the settle wait
- **THEN** it does not request that person again

#### Scenario: A team swapped for members

- **GIVEN** GitHub swapped a requested team for its members
- **WHEN** Calmer fills the gap
- **THEN** it makes no second request for the team

### Requirement: Scheme A: requests only add

Calmer SHALL always send `union: true` and SHALL never remove, replace or dismiss a request. It SHALL never ask the author, someone already asked or someone who reviewed this head. A test SHALL fail when `union: true` is dropped.

**Decisions**: D133

#### Scenario: Dropping union fails a test

- **GIVEN** the request code with `union: true` removed
- **WHEN** the mutation proof runs
- **THEN** a named test fails

#### Scenario: The author is never asked

- **GIVEN** a reviewer map that names the pull request's author
- **WHEN** the request is planned
- **THEN** the author is left out

### Requirement: Scheme A: people go before teams

People SHALL be requested before teams, because GitHub allows 15 pending requests. Teams SHALL be asked by slug (`org/team`) and never expanded. A bot SHALL count as asked but never as the human requirement. There SHALL be no rotation and no approval quorum.

**Decisions**: D121, D133

#### Scenario: The request limit

- **GIVEN** 14 pending requests and a map with a person and a team
- **WHEN** the gap is requested
- **THEN** the person is requested first

#### Scenario: A bot is not the human requirement

- **GIVEN** a bot as the only requested reviewer
- **WHEN** the human requirement is judged
- **THEN** it is not met

### Requirement: Scheme A: when rules select reviewers

A reviewer's `when` SHALL be `always`, `{paths: [globs]}` or `fallback`, and `fallback` SHALL apply only when no person or team is present after the wait. CODEOWNERS SHALL be read from the base branch, and Calmer SHALL work with CODEOWNERS and team auto-assignment and never fight them.

**Decisions**: D121, D133

#### Scenario: A fallback with a code owner present

- **GIVEN** a `fallback` reviewer and a code owner that GitHub requested
- **WHEN** the gap is planned
- **THEN** the fallback reviewer is not requested

#### Scenario: A paths rule

- **GIVEN** a reviewer with `{paths: ["docs/**"]}` and a change outside docs
- **WHEN** the gap is planned
- **THEN** that reviewer is not requested

#### Scenario: A pull request head that edits CODEOWNERS changes nothing

- **GIVEN** a pull request whose head edits `CODEOWNERS`
- **WHEN** the gap is planned
- **THEN** the owners are read from the base branch and the edit has no effect

### Requirement: Scheme A: a re-request is stale-only and once per head

Calmer SHALL re-request only a reviewer with `changes_requested` on an older head, an approver whose approval went stale, or a bot that does not review each push. It SHALL do so at most once per head, within 3 review rounds, and only after that reviewer's threads are fixed, outdated or answered. It SHALL never re-request a standing approval or a comment-only review.

**Decisions**: D133

#### Scenario: Threads are still open

- **GIVEN** a reviewer with `changes_requested` on an older head and an unanswered thread
- **WHEN** the re-request is planned
- **THEN** nothing is requested

#### Scenario: Past the cap

- **GIVEN** the third review round is spent
- **WHEN** the re-request is planned
- **THEN** nothing is requested

### Requirement: Scheme A: one planRerequests serves both commands

The re-request rule SHALL be code once, in `planRerequests(snapshot, outcomes, policy)` of `core/round`. `calmer pr request-reviews` and `calmer pr round` SHALL both call it and then the one provider function `changeHost.requestReviews`. Until the outcomes change merges, `request-reviews` SHALL be coded against a stub with the frozen signature.

**Decisions**: D133, D240

#### Scenario: Both paths end in one function

- **GIVEN** the two commands under a spy on `requestReviews`
- **WHEN** each runs a re-request
- **THEN** both calls arrive at the same provider function

### Requirement: Scheme A: a 403 is unavailable and a missing permission asks for nothing

A 403 "Upgrade your plan" SHALL be `unavailable` and not an error, and a permission failure SHALL be `unreadable`, an error. When the viewer permission is below WRITE, Calmer SHALL request nothing and print "native only".

**Decisions**: D133

#### Scenario: A plan-gated 403

- **GIVEN** a request that GitHub answers with 403 "Upgrade your plan"
- **WHEN** the result is read
- **THEN** the reviewer is `unavailable` and the command does not fail

#### Scenario: No write access

- **GIVEN** a viewer permission of read
- **WHEN** `calmer pr request-reviews` runs
- **THEN** it requests nothing and prints "native only"

### Requirement: Scheme A: a wanted name that is missing is reported

After it requests, `calmer pr request-reviews` SHALL read the requests again. A wanted name that is missing SHALL print `request-ignored: <login>` and the command SHALL exit 1. With `--dry-run` it SHALL print the planned requests and write nothing.

**Decisions**: D133

#### Scenario: The request was ignored

- **GIVEN** a request that GitHub drops silently
- **WHEN** the command re-reads
- **THEN** it prints `request-ignored: <login>` and exits 1

#### Scenario: A dry run writes nothing

- **GIVEN** `--dry-run`
- **WHEN** the command runs
- **THEN** it makes no write call

### Requirement: Scheme A: reviewers are matched on node id and kind

A configured reviewer SHALL be stored with its node id, read once when it is added, and SHALL be matched on that id and the kind. A renamed account still counts; a reused login and a user named like a bot never count. `doctor` SHALL flag a changed id, and an entry with no id SHALL be `unavailable` with a red line that names the step.

**Decisions**: D458

#### Scenario: A renamed account

- **GIVEN** a reviewer whose login changed and whose id did not
- **WHEN** the reviewers are matched
- **THEN** the account still counts as that reviewer

#### Scenario: An entry with no id

- **GIVEN** a `review.reviewers` entry with no `id`
- **WHEN** `doctor` runs
- **THEN** it is red and names the step that stores the id

### Requirement: Scheme A: the review limits are warnings

The per-person cap of 5 pull requests and the one limit "how many agent PRs may wait for you at once" (5) SHALL be warnings only. `work` SHALL mention the limit and ask once and never refuse.

**Decisions**: D025, D132, D161

#### Scenario: The sixth waiting pull request

- **GIVEN** 5 agent pull requests that wait for the user
- **WHEN** `work` starts another
- **THEN** it warns and asks once and does not refuse

### Requirement: Scheme A: the review switch and the waiting limit are registry rows

The registry topic `review-people` SHALL hold `review.enabled`, a boolean that is off by default, and `wip.review_queue`, a whole number of at least 1 or the word `off`, 5 by default. Both rows SHALL live on the global, organization and repository layers and need a change host. `review.enabled` SHALL switch only Calmer's own review requests, and `wip.review_queue` SHALL be the one limit of agent pull requests that wait for you.

**Decisions**: D123, D131, D161

#### Scenario: Nothing answered

- **GIVEN** no layer sets either key
- **WHEN** the defaults are read
- **THEN** `review.enabled` is false and `wip.review_queue` is 5

#### Scenario: A value that is not a limit

- **GIVEN** a request to set `wip.review_queue` to 0 or to "none"
- **WHEN** the value is validated
- **THEN** it is refused, and 7 and "off" are accepted

### Requirement: Scheme A: AI review has three modes

The AI review of a bot reviewer SHALL be advisory (never blocks), a gate (blocks on unresolved top-severity findings; a gate thread clears only when it is outdated and the bot has reviewed the current head, and v2.0.0 has no action that overrides it) or approvals-count (pinned to the sha and dropped on a new commit). A missing verdict SHALL be unknown and never clean. An explicit session instruction SHALL override the mode.

**Decisions**: D030, D918

#### Scenario: An approval on an older head

- **GIVEN** the mode approvals-count and a bot approval for sha A
- **WHEN** the head moves to sha B
- **THEN** the approval no longer counts

#### Scenario: A missing verdict

- **GIVEN** a gate bot that has not reviewed
- **WHEN** the verdict is read
- **THEN** it is unknown and not clean

### Requirement: Scheme A: the per-person limit warns and skips only backup reviewers

The request planner SHALL read the row `review.per_person_cap` (a whole number of at least 1 or `off`, default 5). A human reviewer asked every time or for matching files who already has that many reviews waiting (`review.loads`, by lowercase login) SHALL still be requested, with a warning line. A backup reviewer over the limit SHALL be skipped with a reason. Teams and bots SHALL NOT be counted, and `off` SHALL turn the check off.

**Decisions**: D132

#### Scenario: A reviewer over the limit is still asked

- **GIVEN** the limit 5 and a reviewer asked every time who already has 5 reviews waiting
- **WHEN** `pr request-reviews` plans the requests
- **THEN** the reviewer is requested and the output says the reviewer already has 5 reviews waiting and the limit is 5

#### Scenario: A backup reviewer over the limit is skipped

- **GIVEN** the limit 5 and a backup reviewer who already has 5 reviews waiting, and nobody else present
- **WHEN** `pr request-reviews` plans the requests
- **THEN** nobody is requested and the skipped list gives the limit as the reason

### Requirement: Scheme A: a request is found again by kind and name

After a request, the command SHALL look for each wanted person, bot and team in the new read by kind and lower-case name, and a bot SHALL not need its [bot] suffix to match. A name that is found SHALL not print `request-ignored`.

**Decisions**: D1038

#### Scenario: A requested bot and a requested team

- **GIVEN** a request for the bot copilot-pull-request-reviewer[bot] and the team acme/core that GitHub recorded
- **WHEN** the read after the request lists them
- **THEN** the command prints `requested` for both, prints no `request-ignored` line and exits 0

#### Scenario: A person named like a bot

- **GIVEN** a request for a bot and a read that lists only a person with the same login
- **WHEN** the read after the request is compared
- **THEN** the bot is reported as `request-ignored` and the command exits 1
