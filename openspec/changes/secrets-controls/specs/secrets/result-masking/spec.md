## Purpose

Every tool result is masked in node before the model reads it, the same way on every client that can replace a result. This capability defines what the result handler masks, how it treats large results, unknown shapes and failed calls, and the stated limit of Codex.

## ADDED Requirements

### Requirement: Every tool result is masked in node before the model reads it

The result handler SHALL mask every string value of the exact `tool_response` of the event (Claude `PostToolUse` `updatedToolOutput`, OMP `tool_result` with `details` too), keys and array lengths unchanged, in node on every result with no shell prefilter, whatever the tool or shape, scanning each leaf as `<key>: <value>`, masking a key that is itself a secret, and leaving images, binaries and structured parts untouched.

**Decisions**: D309, D319, D457

#### Scenario: A key that is the token

- **GIVEN** an MCP result `{"password":"Hunter2-seeded-value"}`
- **WHEN** the result is masked
- **THEN** the value is masked, the keys and lengths are unchanged

### Requirement: A large result is masked in overlapping chunks under one deadline

A large result SHALL be masked whole in 256 KB chunks that overlap by 16 KB, under one deadline of 40 s (a ceiling; a hook's remaining budget replaces it) that counts reading, parsing, scanning and answering. When the budget runs out the cut SHALL back off one overlap to whitespace and before any `-----BEGIN` with no `-----END`, and the rest SHALL be replaced with "N MB were not checked for secrets and were not shown; run it again with the output filtered, for example `| tail -200`".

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

#### Scenario: The record file

- **GIVEN** a client that has recorded results of an unknown shape
- **WHEN** the next one is recorded
- **THEN** `state/mask-unknown.<client>` holds the count of all of them and the latest 50 records, each with the tool name, at most 50 key names and the time, and nothing else

#### Scenario: The doctor line

- **GIVEN** records of unknown shapes on one or more clients
- **WHEN** `doctor` runs
- **THEN** its Secrets line says how many results of an unknown shape each client had, in the approved wording (RV-260), and the line stays green; with no record the line is absent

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

**Decisions**: D309, D450, D752

#### Scenario: A shell result on Codex

- **GIVEN** a Codex shell result that holds a token (wave-0 client fixture test-w0-c)
- **WHEN** it reaches the model
- **THEN** it is unmasked and `doctor` has stated that limit
