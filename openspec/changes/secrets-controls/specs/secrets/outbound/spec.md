## Purpose

The outbound controls decide what may leave the machine and what the model may see. They judge send-class calls for secrets, scan the commits that a push would send, and mask every tool result before the model reads it. Each decision is the same function for every client, and every refusal gives a fixed reason that holds no part of the text.

## ADDED Requirements

### Requirement: The outbound decision runs on seven send classes only

The outbound decision SHALL run only on send-class calls: (1) `gh pr|issue|release|gist … create|comment|edit|review` with a text flag; (2) `gh api` with `-f`, `-F` or `--input`, GraphQL mutations and REST routes with a text field; (3) `git commit` and `git tag` with `-m` or `-F`; (4) `git push`; (5) `curl`, `wget`, `ssh`, `scp`, `rsync`, `nc`, `ncat`; (6) publish verbs; (7) every MCP tool.

**Decisions**: D311, D305

#### Scenario: A quiet call

- **GIVEN** a call that is in none of the seven classes
- **WHEN** the hook judges it
- **THEN** no scan runs

### Requirement: The decision table is one function for every client

An anchored or structural hit SHALL be denied on every client; a contextual-only hit and an unresolved carrier SHALL ask on Claude Code, confirm in the UI on OMP (deny where there is none) and be denied on Codex with the terminal instruction; a scan error, timeout or missing data SHALL be denied, except that `git commit` and `git tag` fall back to the core rules; an allowlisted value SHALL pass only when a push adds it to its file.

**Decisions**: D305, D308, D311

#### Scenario: A contextual hit on Codex

- **GIVEN** a contextual-only hit
- **WHEN** the hook judges it on Codex
- **THEN** the call is denied with the reason that tells the user to run `calmer secrets allow <id>` in a terminal

### Requirement: Carriers are expanded and read before the scan

In every send segment `$NAME` and `${NAME}` SHALL be expanded against the hook's own environment, and `@file`, `--data-binary @-`, `-F f=@file`, `-T` and `--body-file` operands SHALL be read, at most 1 MB each; only a regular file that is read as it is counts, and a larger file SHALL be denied with "too large to check".

**Decisions**: D311, D457

#### Scenario: A token in a variable

- **GIVEN** `curl -H "Authorization: Bearer $GITHUB_TOKEN"` and a set `GITHUB_TOKEN`
- **WHEN** the hook judges it
- **THEN** the value is scanned and the call is denied

### Requirement: An unreadable text source is an unresolved carrier

A send whose text comes from standard input (`-F -`, `--body-file -`, `@-`, a `<` redirect), a non-regular file, a path that cannot be read, a glob operand or a variable that the hook cannot resolve, or a `$(…)` or backtick, SHALL give the one contextual result with its own reason; a file that starts with a gzip, zip, xz, zstd, bzip2 or 7z signature SHALL give the same result.

**Decisions**: D457, D311

#### Scenario: A body from standard input

- **GIVEN** `gh issue comment 5 -F -`
- **WHEN** the hook judges it on Claude Code
- **THEN** it asks with the unresolved-carrier reason

### Requirement: Release and gist operands and text flags are class-1 sends

The file operands of `gh gist create`, `gh gist edit --add`, `gh release create` and `gh release upload` SHALL be read as class-1 sends under the 1 MB cap, and the flags `--notes`, `-n`, `--notes-file`, `--title`, `-t` and `--desc` SHALL be class-1 text like `--body`.

**Decisions**: D457

#### Scenario: A seeded token in release notes

- **GIVEN** `gh release create v1 --notes "<seeded token>"`
- **WHEN** the hook judges it
- **THEN** it is denied

### Requirement: Other push and send routes are covered and unreadable deciding fields are denied

`gh repo create --push`, `git subtree push`, `git send-pack`, REST `PUT …/contents/<path>` and GraphQL `createCommitOnBranch` SHALL be push or send class with their base64 content fields decoded before the scan; a `gh api graphql` call whose `query` cannot be read, and a `gh api` write whose deciding field (`query`, `event`, `enforcement`) cannot be read, SHALL be denied under every authority value.

**Decisions**: D311, D457

#### Scenario: A query from a missing file

- **GIVEN** `gh api graphql -F query=@/nonexistent`
- **WHEN** the hook judges it
- **THEN** it is denied and the reason names no part of the query

### Requirement: A send that is too large or too late is denied with no ask

A send over the size cap, or one whose judgement is not finished at the deadline, SHALL be denied on every client with the too-large reason, never asked; a write tool that is not a send SHALL keep its ask. The deadline SHALL be one deadline of about 3 s anchored at the start of the process, and a PreToolUse input above about 24 MB SHALL not be parsed.

**Decisions**: D311, D457

#### Scenario: A 5 MB comment body

- **GIVEN** a `gh issue comment` body of 5 MB
- **WHEN** the hook judges it
- **THEN** it is denied with the too-large reason on every client

### Requirement: Reasons hold a label, a count, a length and a line number

The reasons of the outbound guard and the write guard SHALL hold the rule's label from the dataset, a count, a length and a line number and nothing of the call, not even a masked preview; the preview, the commit and the file are in the block record and in the output of `calmer secrets scan`; a reason for a direct-token `curl` to a GitHub host SHALL name `gh api` as the way to make the call.

**Decisions**: D305, D486

#### Scenario: A denied token

- **GIVEN** a denied `gh pr comment` with a seeded token
- **WHEN** the reason is printed
- **THEN** it names the rule label, a length and a line, and no part of the text

### Requirement: A text to the upstream of a contribution is also checked for private strings

After the secrets scan, a text whose target is the upstream of a `contrib/<id>` record SHALL be run through the private-strings check of `contribute`, however it reaches the call. The target SHALL be read from `-R`, `--repo`, `GH_REPO`, a URL, a REST path, a GraphQL node id or an MCP write tool's `owner` and `repo`; a form that cannot be mapped is unknown and counts as the upstream while a record exists. A hit SHALL be denied.

**Decisions**: D480, D487, D729, D737

#### Scenario: A numeric repository id

- **GIVEN** a call that names the target as `repositories/<id>/…` while a contribution record exists
- **WHEN** the hook judges it
- **THEN** the target counts as unknown and the private-strings check runs

### Requirement: Version 2.0.0 rewrites no call

No hook of version 2.0.0 SHALL rewrite a command or an input (no `updatedInput` key in any answer); the race of a file or ref that changes between the scan and the command SHALL be a stated limit of the README and `doctor`.

**Decisions**: D457, D305

#### Scenario: A deny answer

- **GIVEN** any answer of any hook on any client
- **WHEN** it is inspected
- **THEN** it holds no `updatedInput` key

### Requirement: A push with a hidden configuration is denied

A `git push` that carries `-c`, `--git-dir`, `--work-tree`, `--namespace`, `--repo`, `--receive-pack` or `--exec`, or a `GIT_*` word, SHALL be denied with "run a plain git push".

**Decisions**: D457

#### Scenario: A push with -c

- **GIVEN** `git -c core.hooksPath=/x push`
- **WHEN** the hook judges it
- **THEN** it is denied with "run a plain git push"

### Requirement: The push range is computed against the target remote only

The push scan SHALL read `git rev-list --parents <pushed refs> --not --remotes=<target>`, the target being the named remote or the branch's push remote (`pushInsteadOf` honoured); a bare URL scans everything the refs reach. When the target cannot be resolved it SHALL use the superset: commits of `refs/heads/**` and `refs/tags/**` that the tracking refs lack, every ref for `--mirror`, never the pins.

**Decisions**: D360, D378, D366

#### Scenario: A secret in a pin ref

- **GIVEN** a secret in a `refs/calmer/pruned` pin
- **WHEN** `git push origin feature` runs
- **THEN** the push is not blocked by the pin

### Requirement: The diff command is fixed and one reader parses every part

The push scan SHALL read each commit with `git diff-tree -r -p --root -c --no-renames --no-ext-diff --no-textconv --text` through `core/exec.mjs`; one reader SHALL parse ordinary and combined parts, taking the column count from the first hunk header, counting a line as added only when every column holds `+`, treating CRLF as LF and every line before the first hunk as a header, and a `Subproject commit` part as no content.

**Decisions**: D404, D411, D419, D420

#### Scenario: Secrets that hide from a plain diff

- **GIVEN** a token added in a `-diff` file, a NUL file and the first commit
- **WHEN** the hook and `secrets scan` run
- **THEN** each finds it, and a version without `--text` fails the suite

#### Scenario: Parts that a naive reader gets wrong

- **GIVEN** a content line that ends in CR, a 4-parent octopus merge, a first hunk that is a pure deletion, and content lines that start with `+` or a space
- **WHEN** the push scan reads the commits
- **THEN** every added line is scanned once and no removed line is scanned

### Requirement: A merge with a binary combined part is denied in the hook and read again by scan

A merge whose combined part prints `Binary files differ` SHALL be denied in the hook with "too large or binary to check here: run `calmer secrets scan <id>`" and an uncleared push record; `calmer secrets scan <id>` SHALL read that path again with `git diff-tree -r -p --root -m --no-renames --no-ext-diff --no-textconv --text <commit> -- :(top,literal)<path>`, and a re-read that prints no part for its path SHALL be an unreadable push.

**Decisions**: D710, D425

#### Scenario: A NUL file resolved in a merge

- **GIVEN** a merge that adds a token only in a NUL file's resolution
- **WHEN** the hook runs and then `secrets scan <id>` runs
- **THEN** the hook denies, the scan finds the token

### Requirement: The hook allows only a cleared record and streams within a cap

The hook SHALL allow a push when its cleared record has the same epoch and a valid HMAC; otherwise it SHALL scan within the deadline, save nothing from a clean pass, stream git's output and stop git when one file's part passes 10 MB. A pass that does not finish and a part over the cap SHALL be denied on every client with "too large to check here: run `calmer secrets scan <id>`" and an uncleared record.

**Decisions**: D358, D412, D425, D708, D712

#### Scenario: A part of 10 MB plus 1 KB

- **GIVEN** a push whose largest file part is 10 MB plus 1 KB
- **WHEN** the hook runs
- **THEN** it is denied with the too-large reason and an uncleared record

### Requirement: A push that git cannot read is denied

The push scan SHALL trust a read only when `git rev-list` and `git diff-tree` exit 0 and the stream ended because git did; a missing object, git failing mid-stream, an early end and a shallow boundary commit SHALL each be denied on every client with "could not read the push; run `calmer secrets scan <id>`" and a push record.

**Decisions**: D416, D427, D711

#### Scenario: A shallow clone

- **GIVEN** a clone made with `--depth 1` whose range holds the boundary commit
- **WHEN** the hook runs
- **THEN** it is denied with a record and denied again with the same id

### Requirement: The git calls of the push scan fetch nothing and read no replaced object

The git calls of the push scan SHALL set `GIT_NO_REPLACE_OBJECTS=1` and `GIT_NO_LAZY_FETCH=1`, so that a blob that is not local fails the call (exit 128) and the push is denied with "too large to check here: run `calmer secrets scan <id>`"; `GIT_TERMINAL_PROMPT=0` alone SHALL NOT be relied on. A call that reads only names (`--raw`, `--name-only`) needs no blob.

**Decisions**: D416, D457

#### Scenario: A blob that is not local

- **GIVEN** a partial clone whose range holds a blob that is not local (wave-0 git fixture test-w0-g)
- **WHEN** the hook runs
- **THEN** the git call fails with exit 128 and the push is denied with the too-large reason, with no network fetch

#### Scenario: Only names are read

- **GIVEN** a call that reads `--raw` or `--name-only` output only
- **WHEN** the scan runs it with the two environment words set
- **THEN** it needs no blob and does not fail

### Requirement: Submodule, LFS and ref routes cannot hide a commit

A push whose effective recurse mode (flag, else `push.recurseSubmodules`, else `submodule.recurse`) is `on-demand` or `only` and whose range changes a gitlink SHALL be denied with "push the submodule first, then use --recurse-submodules=check". An LFS pointer SHALL be scanned through its local object up to 10 MB; an unresolvable source SHALL be denied; `push.followTags` and `mirror` widen the range.

**Decisions**: D457, D360

#### Scenario: An on-demand push

- **GIVEN** a range that changes a gitlink and `--recurse-submodules=on-demand`
- **WHEN** the hook runs
- **THEN** it is denied, while `check` and `no` pass

### Requirement: Installed scanners add findings offline

Installed gitleaks, Betterleaks, TruffleHog, Kingfisher and Titus SHALL be used as extra engines in the push scan only, offline (`--no-verification`, `--no-validate`, the network denied where the OS allows) and only to add findings; live verification SHALL never be allowed.

**Decisions**: D304, D315

#### Scenario: Kingfisher on the path

- **GIVEN** Kingfisher on the PATH
- **WHEN** the push scan runs
- **THEN** it runs with `--no-validate` and its findings only add to Calmer's

### Requirement: Every tool result is masked in node before the model reads it

The result handler SHALL mask every string value of the exact `tool_response` of the event (Claude `PostToolUse` `updatedToolOutput`, OMP `tool_result` with `details` too), keys and array lengths unchanged, in node on every result with no shell prefilter, whatever the tool or shape, scanning each leaf as `<key>: <value>`, masking a key that is itself a secret, and leaving images, binaries and structured parts untouched.

**Decisions**: D309, D319, D457

#### Scenario: A key that is the token

- **GIVEN** an MCP result `{"password":"Hunter2-seeded-value"}`
- **WHEN** the result is masked
- **THEN** the value is masked, the keys and lengths are unchanged

### Requirement: A large result is masked in overlapping chunks under one deadline

A large result SHALL be masked whole in 256 KB chunks that overlap by 16 KB, under one deadline of about 3 s that counts reading, parsing, scanning and answering. When the budget runs out the cut SHALL back off one overlap to whitespace and before any `-----BEGIN` with no `-----END`, and the rest SHALL be replaced with "N MB were not checked for secrets and were not shown; run it again with the output filtered, for example `| tail -200`".

**Decisions**: D325, D309

#### Scenario: A token across a chunk boundary

- **GIVEN** an RSA-4096 PEM across a chunk boundary
- **WHEN** the result is masked
- **THEN** the key is masked whole

### Requirement: The input-size limit applies to PreToolUse only

The input-size limit of about 24 MB SHALL apply to PreToolUse only; the result hook SHALL treat a result as the client delivered it, mask it under the chunk rule and the deadline above, and keep reading its input to the end after it has answered.

**Decisions**: D325, D309

#### Scenario: A result as the client delivers it

- **GIVEN** a result of the size that a client delivers (wave-0 client fixture test-w0-c: Claude Bash cut at 30,000 characters, Claude MCP up to 10 MB)
- **WHEN** the result hook runs
- **THEN** it masks the result in chunks under the deadline, applies no 24 MB limit and reads its input to the end

### Requirement: An unknown result shape is masked and recorded by name only

A shape that the walker does not know SHALL be masked in every string it holds and recorded by tool name and key names only, with key names masked first, in `state/mask-unknown.<client>`, which `doctor` counts; it is not a failure.

**Decisions**: D722, D457

#### Scenario: A new tool shape

- **GIVEN** a result of a shape that the walker lacks, with a seeded token as a key
- **WHEN** it is masked
- **THEN** every string is masked and the record holds no token and no value

### Requirement: Failed calls are masked only where the client can replace the text

The failed-call handler SHALL serve OMP `tool_result`, which replaces content, `details` and `isError`. Claude `PostToolUseFailure` accepts only `additionalContext` and Codex has no failed-call event, so there the output of a failed call SHALL reach the model as it is, a stated limit in the README and `doctor`; the release SHALL NOT wait for it.

**Decisions**: D347, D450, D309

#### Scenario: Claude and Codex failed calls

- **GIVEN** a failed call on Claude Code or Codex (wave-0 client fixture test-w0-c)
- **WHEN** `doctor` runs
- **THEN** it prints the line for that client's stated limit

#### Scenario: An OMP failed call

- **GIVEN** an OMP tool error whose text holds a seeded token
- **WHEN** the handler runs on `tool_result`
- **THEN** content, `details` and `isError` hold no token

### Requirement: Codex hooks mask no result

On Codex the hooks SHALL mask no result: `updatedToolOutput` and `updatedMCPToolOutput` are ignored by Codex 0.134.0, so shell, patch and MCP results reach the model as they are, and the README and `doctor` say so. Locks and the push scan still work on Codex; the release does not wait for the masking.

**Decisions**: D309, D450

#### Scenario: A shell result on Codex

- **GIVEN** a Codex shell result that holds a token (wave-0 client fixture test-w0-c)
- **WHEN** it reaches the model
- **THEN** it is unmasked and `doctor` has stated that limit
