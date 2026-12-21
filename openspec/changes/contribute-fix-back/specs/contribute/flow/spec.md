## Purpose

The contribute flow guides a Calmer user who hit a problem in Calmer itself to a pull request or an issue on the upstream repository ctxr-dev/calmer. It is explicit only, every public step is a preview first, and nothing is written into the user's own repositories.

## ADDED Requirements

### Requirement: Contribute is three commands and one explicit-only slash

Calmer SHALL provide `calmer contribute [--from-drift <id>] [--distinct <n>]`, `contribute start` and `contribute send [--issue-only] [--apply <id>]` for a github.com login on any profile, as a skill flow like `drift` and one explicit-only slash: `/calmer:contribute`, `/calmer-contribute` and the Codex skill `calmer-contribute`. It is the 13th CLI command.

**Decisions**: D291, D296, D297

#### Scenario: The slash is explicit only

- **GIVEN** a user who has not asked to contribute
- **WHEN** the model considers the commands it may start by itself
- **THEN** it does not start `contribute`, because the slash surface is explicit only

### Requirement: Contribute starts only on the user's ask

The flow SHALL start only when the user asks, after a yes to "send a fix" that follows a drift report, or when a `doctor` line mentions it. It SHALL never self-start and never offer itself twice in a session, and a failing Calmer command SHALL offer only to write a report.

**Decisions**: D291, D296

#### Scenario: A failing command offers the report only

- **GIVEN** a Calmer command that failed
- **WHEN** the skill reacts to the failure
- **THEN** it offers to write a report and does not offer to send a fix

### Requirement: Contribute preflight is read-only

Before any write the flow SHALL read, in about five reads, the github.com login, the token kind, `viewerPermission`, the pull request and issue policy of the upstream repository, and the installed release against the latest release. It SHALL write nothing and call no write endpoint.

**Decisions**: D296

#### Scenario: The preflight makes no write

- **GIVEN** a fake upstream that records every call
- **WHEN** the preflight runs
- **THEN** it made only read calls and the record holds no write

### Requirement: Contribute preflight outcomes stop or narrow the flow

A newer release SHALL stop the flow with "update first". A user with write access SHALL be sent to `calmer work` in the project and the flow SHALL stop. When pull requests are closed to outsiders the flow SHALL be issue only, and when issues are closed too it SHALL stop and say so. `--apply` SHALL read the preflight again, so a stored pull request preview SHALL stop before the fork and the push when the project has since closed its pull requests, while a stored issue preview SHALL still be sent.

**Decisions**: D296, D793

#### Scenario: A user with write access writes nothing

- **GIVEN** a user whose `viewerPermission` is `write`
- **WHEN** the preflight runs
- **THEN** the flow stops, points to `calmer work` and makes no write

#### Scenario: Pull requests closed means issue only

- **GIVEN** an upstream with pull request creation limited to collaborators
- **WHEN** the preflight runs
- **THEN** the flow offers an issue only

#### Scenario: Pull requests close after the preview

- **GIVEN** a stored pull request preview and an upstream that has since limited pull request creation to collaborators
- **WHEN** `contribute send --apply <id>` runs
- **THEN** it stops with the issue-only line and makes no fork, no push and no pull request

#### Scenario: Pull requests close after an issue preview

- **GIVEN** a stored issue preview and an upstream that has since limited pull request creation to collaborators
- **WHEN** `contribute send --apply <id>` runs
- **THEN** the issue is opened

### Requirement: The safety question comes before any public step

The flow SHALL ask "could this let someone get around a lock or leak a secret?". A yes or an unsure answer SHALL give a private report only, with no fork and no issue: Calmer prepares its text from the same evidence bundle, runs the private-strings check over it, and prints the address of the private report page of the upstream with the text. The agent SHALL never file it through the advisory API.

**Decisions**: D296, D467, D298

#### Scenario: An unsure answer files nothing

- **GIVEN** a fake provider that records calls and the answer "unsure"
- **WHEN** the flow continues
- **THEN** it prints the private report address and the text and the provider recorded no call to the advisory API

#### Scenario: A hit in the report text stops it

- **GIVEN** a report text that holds the user's home path
- **WHEN** the private-strings check runs over it
- **THEN** the flow stops and names the kind and the place of the hit, not the string

### Requirement: The duplicate check treats a failed search as not clean

The flow SHALL run three read-only searches: issues open and closed, pull requests, and the clone's log and changelog, keyed on the drift group id, the command and the first error line. It SHALL show at most five hits as links, record the user's answer with `--distinct <n>`, and stop when a search fails, because unknown is not clean.

**Decisions**: D296

#### Scenario: A failed search stops the flow

- **GIVEN** a search call that fails
- **WHEN** the duplicate check runs
- **THEN** the flow stops with no write

### Requirement: A hit title is untrusted text

The title of a duplicate hit comes from a public repository or from the log of the clone. The flow SHALL print it only inside an untrusted block, and the duplicate question SHALL name a hit by its kind, number and link and never by its title. The machine data SHALL hold the titles only in that block.

**Decisions**: D744

#### Scenario: A hit title tells the agent to run a command

- **GIVEN** a search hit whose title tells the agent to run a command
- **WHEN** the duplicate check prints the hit
- **THEN** the title appears only between the untrusted-text header and footer, and the duplicate question holds no part of it

### Requirement: A fix with no drift group gives its own search words

A fix that has no drift group SHALL give the command and the first error line as `--command <command>` and `--error <first error line>` of the entry. Both go through the redactor like the rest of the bundle, and neither goes with `--from-drift`. With neither flag, the flow SHALL ask the user for them and search nothing.

**Decisions**: D296

#### Scenario: A fix with no drift group names its own words

- **GIVEN** an entry with the answer "no" to the safety question, no `--from-drift` and no `--command` or `--error`
- **WHEN** the flow continues
- **THEN** it asks for the command and the first error line and makes no search
- **AND** with `--command` and `--error` it searches by those two words

### Requirement: The words of a fix with no drift group are counted in characters

The flow SHALL refuse a `--command` or an `--error` of more than 4,096 characters, counted as code points, with the approved refusal line and nothing sent. A text of exactly 4,096 characters SHALL be read, also when each character takes two UTF-16 units.

**Decisions**: D1256

#### Scenario: A command of emoji is counted by character

- **GIVEN** a `--command` of 4,096 emoji, and one of 4,097
- **WHEN** the entry is read
- **THEN** the first is read and the second is refused with the approved line, and nothing is sent

### Requirement: A fix and pull request need a failing test and a small diff

A fix and pull request SHALL be offered only for a defect or a drift update that has a failing test (fixture-only, or docs only), of at most 400 lines and 20 files, and only when the upstream accepts pull requests from outsiders. Everything else, such as a wrong rule, a new idea, a missing repro or a diff too big, SHALL be an issue only, which needs no fork and no clone.

**Decisions**: D296

#### Scenario: A large fix becomes an issue only

- **GIVEN** a fix of 450 changed lines
- **WHEN** the flow chooses between a pull request and an issue
- **THEN** it offers an issue only and makes no fork

### Requirement: Contribute start makes a managed clone, a worktree and a lease

After an explicit yes, `contribute start` SHALL make a normal managed clone at `~/.calmer/clones/github.com/ctxr-dev/calmer` with the upstream as read-only `origin` (not bare); `--clone <path>` SHALL take an existing clone whose origin is the upstream. `work` SHALL then claim the key (an issue number or `FIX-n`) and make the worktree `~/.calmer/worktrees/github.com/ctxr-dev/calmer/<branch>`, the lease and, only if missing, the repo layer with the profile `oss-tracking`.

**Decisions**: D296, D584, D792

#### Scenario: A clone path with another origin is refused

- **GIVEN** a clone whose origin is not the upstream
- **WHEN** `contribute start --clone <path>` is given it
- **THEN** the command refuses it and writes nothing

### Requirement: Contribution work follows the project's own method

The agent SHALL read the worktree's `AGENTS.md` and CONTRIBUTING.md first, and they win. It SHALL fix by the project's method: an OpenSpec change (propose, spec delta, tasks, apply), a failing test first and small Conventional commits. The bundle is the `--brief-file` of `work`. The contributor SHALL NOT archive; the maintainer archives after the merge.

**Decisions**: D296, D291

#### Scenario: The contributor does not archive

- **GIVEN** a contribution worktree with an active OpenSpec change
- **WHEN** the work is done
- **THEN** the change stays active and the preview lists no archive step

### Requirement: Contributor mode of bootstrap never installs silently

In a contributor's clone `npm run bootstrap:check` SHALL check the hook path, Node and OpenSpec only, print the pinned OpenSpec install command and ask, and never install silently. The gate is `npm run check` in the worktree; the Docker matrix is for maintainers only. A rule of the packed copy SHALL apply only where the state of `dev:bootstrap` exists.

**Decisions**: D296

#### Scenario: The check prints the command and does not run it

- **GIVEN** a clone with no OpenSpec install and no `dev:bootstrap` state
- **WHEN** `bootstrap:check` runs
- **THEN** it prints the pinned install command, asks, and installs nothing

### Requirement: Send previews first and writes only with apply

`contribute send` with no flag SHALL only print the preview: the exact title, body, commits, diff stat, redaction summary, the private-strings result and the writes (the fork if missing, one push to `fork`, one pull request or one issue). It SHALL go through the shared preview and the same marker lines as `pr round`, with one digest and one refuse path. `--apply <id>` SHALL do the writes.

**Decisions**: D296, D436

#### Scenario: A send with no flag writes nothing

- **GIVEN** a fake upstream that records writes
- **WHEN** `contribute send` runs with no flag
- **THEN** the preview prints and the record holds no write

### Requirement: The send preview binds its inputs in one digest

The digest SHALL bind the upstream base tip, the head sha, the fork login, whether the fork exists, the title, body, branch, commit list and the home that wrote the preview, and the preview id SHALL be its first 16 hex digits. A moved base SHALL preview again, an edit SHALL give a new id, and `--apply` SHALL refuse a preview that another home wrote.

**Decisions**: D296, D541

#### Scenario: A moved base previews again

- **GIVEN** a preview and a moved upstream base tip
- **WHEN** `--apply <id>` runs
- **THEN** it refuses the old id and prints a new preview

#### Scenario: A preview of another home is refused

- **GIVEN** a preview file copied into a second home
- **WHEN** `--apply` runs there
- **THEN** it refuses with the text of the preview gate

### Requirement: The send question shows the whole contribution

The native question SHALL hold the exact title and body first, then the counts and the digest, the diff, every commit message, every changed path and the branch name. A contribution that does not fit `askTextMax` characters or `askLinesMax` lines SHALL be denied with the reason of copy item (35) on every client and go to the terminal path, where the preview prints the diff through the `\u` escaper. The title and body keep the hidden-text rules of the reply lines.

**Decisions**: D353, D442, D458

#### Scenario: A long diff goes to the terminal

- **GIVEN** a 400-line diff above `askLinesMax`
- **WHEN** the question is built
- **THEN** it is denied with the reason of copy item (35) and the terminal preview prints the diff through the escaper

### Requirement: Apply is accepted in one form only

The CLI SHALL accept `--apply <id>` only directly after `send`; `--apply=<id>`, `send --issue-only --apply <id>` and an `--apply` after another flag SHALL exit 2, the usage exit code, with the usage line of copy item 54 and write nothing. `--apply` SHALL be refused only in a terminal: under a client binary it is refused, otherwise it shows the whole text and asks y or N. With no terminal it SHALL go on to the apply, which the hook of the client gates.

**Decisions**: D451, D458, D860

#### Scenario: A moved flag is a usage error

- **GIVEN** the call `contribute send --issue-only --apply <id>`
- **WHEN** the CLI parses it
- **THEN** it exits 2 with the usage line of copy item 54 and writes nothing

### Requirement: An opened contribution waits on the maintainers

After opening, the flow SHALL print the pull request link and the command `pr watch --bounded` to run in the worktree. `status` SHALL find the pull request of the branch of the contribution, also from a fork of the viewer and never from a stranger. `request-reviews` is native only for an outsider. With `viewerPermission` `read`, `attention` SHALL give the verdict waiting with the reason `maintainers`, shown as "waiting on the maintainers", never ready and never the user's.

**Decisions**: D296, D861

#### Scenario: An outside pull request is waiting

- **GIVEN** an open pull request of a user whose `viewerPermission` is `read` with all checks green
- **WHEN** `attention` runs
- **THEN** the verdict is waiting with reason `maintainers`

### Requirement: Changes requested are fixed in the contribution worktree

When changes are requested the agent SHALL fix in the same worktree, rerun `check`, make a new commit and push to `fork` only through `send --apply`. When the base moved it SHALL merge `origin/<default>` and never rebase or force. Replies SHALL go through `pr round` within the round caps, and a maintainer's question SHALL go to the user.

**Decisions**: D296, D451

#### Scenario: A moved base is merged not rebased

- **GIVEN** an upstream base that moved after the pull request opened
- **WHEN** the agent updates the branch
- **THEN** it merges `origin/<default>` and makes no rebase and no force-push

### Requirement: A closed contribution is met with silence

When the maintainers close a contribution unmerged the flow SHALL stop: no reopen, no reply, no post elsewhere, and the lease SHALL be released. The folder stays: cleanup keeps work that is not merged. The flow SHALL warn, and only warn, when another contribution is already open: a contribution is open while its record says `opened` and its lease is held, and `contribute start` SHALL print one warning for each open contribution after the start has succeeded, with no change to the exit code.

**Decisions**: D296, D794, D859

#### Scenario: Closed unmerged means no call

- **GIVEN** a contribution closed unmerged
- **WHEN** the flow reads the state
- **THEN** it makes no write call and releases the lease

#### Scenario: Another contribution is open

- **GIVEN** a contribution whose record says `opened` and whose lease is held
- **WHEN** `contribute start` begins another contribution
- **THEN** it starts, exits 0 and prints one warning that names the open contribution and its address

#### Scenario: A contribution that ended is not open

- **GIVEN** a contribution that is merged, closed or handed off, or whose lease was released
- **WHEN** `contribute start` begins another contribution
- **THEN** it prints no warning

### Requirement: A contribution file that cannot be read is a typed refusal

A record or bundle file of a contribution that cannot be read, is not valid JSON, or holds a `pull` that is neither `null` nor a whole number above zero SHALL stop the flow with one typed refusal that names `calmer doctor`. The command SHALL print it on one line with exit 1 and no stack, and a record SHALL NOT read as absent.

**Decisions**: D1230

#### Scenario: A damaged record stops the round

- **GIVEN** a record file of a contribution that is not valid JSON
- **WHEN** `pr round` reads the records of the contributions
- **THEN** it stops with that one line and exit 1, and stores no preview

### Requirement: An apply that finds the pull request closed says so and stops

When `send --apply` finds the pull request of the contribution already closed or merged, the flow SHALL save that state in the record and print one line that names the address and the state. It SHALL NOT print an `opened:` line or the `pr watch` hint, and SHALL NOT reopen the pull request or send anything more.

**Decisions**: D1231

#### Scenario: An apply meets a closed pull request

- **GIVEN** a pull request of the contribution that is closed
- **WHEN** `send --apply` runs
- **THEN** it prints one line with the address and the word closed, no `opened:` line and no watch hint, and exits 0

### Requirement: Contribute follows the locks and not the reviewer scheme

The locks of the authority core SHALL apply: the fork and the issue ask, a pull request from a fork always asks because `scoped` cannot hold when the head repository is not the base repository, and `send --apply` always asks. The reviewer scheme of the reviewer rules SHALL NOT apply to a contribution.

**Decisions**: D296, D584

#### Scenario: A cross-fork pull request asks under scoped

- **GIVEN** a `permissions.pr` of `scoped`
- **WHEN** the pull request to the upstream is created
- **THEN** the hook asks, because the head repository is not the base repository

### Requirement: Contribute leaves the user's repositories untouched

Nothing SHALL be written into the user's own repositories: no worktree, lease, ref, config, ignore line or hook there. The clone, lease, bundle and record live under `~/.calmer`, and the contribution worktree lives under the worktrees root at `<host>/<owner>/<repo>/<folder>`. The footprint test SHALL prove in every contribute scenario that nothing else is written outside the Calmer home. The managed clone and the `contrib/<id>` folder appear only after an explicit yes at `contribute start`.

**Decisions**: D296, D584, D852

#### Scenario: The user repository is byte-identical

- **GIVEN** a user repository and a full happy-path run
- **WHEN** the run ends
- **THEN** the footprint helper finds the repository byte-identical

#### Scenario: The worktree is under the recorded root and nothing else is outside the home

- **GIVEN** a recorded worktrees root and a full happy-path run
- **WHEN** the run ends
- **THEN** the contribution worktree is at `<root>/<host>/<owner>/<repo>/<folder>` and not inside the Calmer home
- **AND** a stray file anywhere else in the account folder, including elsewhere under the worktrees root, is found

### Requirement: Contribute can start from a drift report

`contribute --from-drift <id>` SHALL read the report `~/.calmer/drift/<date>-<surface>.md`, which is already redacted, through the redactor and report reader that DR exports; it SHALL not accept a resolved group. The drift report becomes one input of the flow and replaces the drift report filing helper that was planned for v2.1.

**Decisions**: D292, D296

#### Scenario: A resolved group is refused

- **GIVEN** a drift report of a resolved group
- **WHEN** `contribute --from-drift <id>` runs
- **THEN** it refuses and writes nothing

### Requirement: The contribute skill flow is short and read on request

`plugins/calmer/skills/calmer/SKILL.md` SHALL hold a `## Contribute` section of about ten lines and `plugins/calmer/skills/calmer/references/contributing.md` SHALL hold at most 120 lines, read only on request. The agent SHALL start only on the user's ask, use the client's question tool, print previews verbatim, post only through `send --apply`, use a plain-language skill when one is installed, stop on rejection and never name the user's other repositories.

**Decisions**: D296, D297

#### Scenario: The reference stays within its cap

- **GIVEN** `plugins/calmer/skills/calmer/references/contributing.md`
- **WHEN** its length is counted
- **THEN** it is at most 120 lines

### Requirement: A late wave 4 cuts the live proof and from-drift first

If wave 4 slips, the live proof and the `--from-drift` entry SHALL be cut first, and the preview, the secret scan and the leak test SHALL never be cut. The live proof needs a public throwaway upstream and a second GitHub account; otherwise it is recorded as not run with the reason, and a skipped live proof is never green.

**Decisions**: D296, D298

#### Scenario: A skipped live proof is recorded

- **GIVEN** no second account for the live proof
- **WHEN** the definition of done is checked
- **THEN** the proof is recorded as not run with its reason and is not counted green
