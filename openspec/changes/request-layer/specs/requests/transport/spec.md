## Purpose

The GitHub transport is the one place that runs `gh api -i` and turns a response into an outcome for the scheduler, so that every GitHub call shows its headers, carries one API version and passes the secret check before it leaves.

## ADDED Requirements

### Requirement: Transport: every GitHub call is gh api -i and stdout is parsed whatever the exit code

Every GitHub call, except the read of the `gh` login, SHALL be `gh api -i`, and its stdout SHALL be parsed whatever the exit code, so that the status and the headers are always read. The login read is a direct `gh api` call outside the transport, because the transport needs the login to exist (D892).

**Decisions**: D081, D892

#### Scenario: A failing call is still parsed

- **GIVEN** `gh api -i` exits 1 with a 404 response on stdout
- **WHEN** the transport reads it
- **THEN** the status 404 and the headers are available to the classifier

#### Scenario: Only the login read bypasses the transport

- **GIVEN** the sources of the skill
- **WHEN** the release check looks for a direct `gh api` call
- **THEN** it finds none except the read of the login, and fails on any other

### Requirement: Transport: a GraphQL response with errors is a failure

A GraphQL response that holds `errors` SHALL be a failure, even when the exit code is 0 and `data` is present.

**Decisions**: D081

#### Scenario: Partial data with errors fails

- **GIVEN** a GraphQL response with `data` and `errors`, exit code 0
- **WHEN** the transport classifies it
- **THEN** the call is a failure

### Requirement: Transport: a GraphQL call is a write only when the operation it runs is not a query

A GraphQL call SHALL be a write when its text holds a mutation and it names no operation. A call that names an operation SHALL be a read only when that name is a valid GraphQL name and the text defines exactly one operation with it and that operation is a query, even when the same text also defines mutations, because GitHub runs only the named operation. The request body SHALL carry the name as `operationName`.

**Decisions**: D081, D934

#### Scenario: A named query in a text that also defines a mutation is a read

- **GIVEN** a text that defines `query Ping` and `mutation Change`
- **WHEN** the call names `Ping`
- **THEN** the call is a read and the request body carries `operationName: Ping`

#### Scenario: A name that does not select a single query is a write

- **GIVEN** the same text
- **WHEN** the call names `Change`, a name the text defines twice, a name the text does not define, or a string that is not a GraphQL name
- **THEN** the call is a write

### Requirement: Transport: a named GraphQL call that does not select one query is a write

A name that is not a GraphQL name, a name defined twice or not at all, a named mutation or subscription, and a caller that asks for a write SHALL make the call a write.

**Decisions**: D934

#### Scenario: A caller that asks for a write

- **GIVEN** a text that defines only `query Ping`
- **WHEN** the call names `Ping` and the caller asks for a write
- **THEN** the call is a write

### Requirement: Transport: the named operation is searched in code, not in commas, comments or strings

A GraphQL call that names an operation SHALL be judged on the code of its text only: a comma counts as white space, and a comment, a string and a block string define nothing. A name inside a comment or a string SHALL NOT turn a read into a write, and a comma SHALL NOT hide a mutation or a second definition of the name.

**Decisions**: D934

#### Scenario: A comma and a string cannot hide a mutation

- **GIVEN** the text `query Other { a },mutation Ping { b(body: " query Ping") }`
- **WHEN** the call names `Ping`
- **THEN** the call is a write

#### Scenario: A comment or a string does not make a read a write

- **GIVEN** a comment `# mutation Ping { b }` on one line and `query Ping { a }` on the next
- **WHEN** the call names `Ping`
- **THEN** the call is a read

### Requirement: Transport: the REST version header comes from one constant

Every REST call SHALL send `X-GitHub-Api-Version: 2026-03-10`, taken from one constant.

**Decisions**: D081

#### Scenario: One constant sets every call

- **GIVEN** the constant is changed in one place
- **WHEN** two different REST calls are built
- **THEN** both carry the new version

### Requirement: Transport: a pure classifier turns a response into an outcome

The classifier SHALL be a pure function of the parsed status, headers and body, and its outcome SHALL tell the scheduler whether to set a gate, retry or fail. A `Retry-After` SHALL be read as seconds or as an HTTP-date, which is the wait from the response `Date` header to that date; with no readable `Date` the limit is secondary with no wait given.

**Decisions**: D079, D1236

#### Scenario: The classifier has no side effect

- **GIVEN** the same parsed response
- **WHEN** it is classified twice
- **THEN** both outcomes are equal and nothing was written

#### Scenario: A retry-after given as a date is a wait

- **GIVEN** a 429 whose `Retry-After` is an HTTP-date 10 minutes after its `Date` header
- **WHEN** the classifier reads it
- **THEN** the outcome is a secondary limit with a wait of 10 minutes

### Requirement: Transport: an error prints the status, the first error and the request id

An error SHALL print the status, the first error message and the request id, and SHALL never print a header dump.

**Decisions**: D081

#### Scenario: A rate-limit error is short

- **GIVEN** a 403 response with many headers
- **WHEN** the error is printed
- **THEN** the output holds the status, the first error and the request id and no other header

### Requirement: Transport: every body and text that leaves passes assertSendable first

Every body that leaves through the transport, and every `gh` or `git` call that carries text, SHALL pass `assertSendable` before the process is spawned.

**Decisions**: D305, D311

#### Scenario: A seeded token never reaches the fake transport

- **GIVEN** a body that holds a seeded token
- **WHEN** the transport is asked to send it
- **THEN** `assertSendable` refuses and the fake transport receives nothing

### Requirement: Transport: the GitHub changelogs are re-read before the layer is built

Before this layer is implemented, the wave-0 record SHALL show that the GitHub GraphQL and REST changelogs were re-read for new, changed, deprecated and removed APIs that Calmer uses or should use.

**Decisions**: D081

#### Scenario: The record is missing

- **GIVEN** no wave-0 changelog record
- **WHEN** the slice is about to start
- **THEN** the slice does not start

### Requirement: Transport: calls run under the user's own gh token

The transport SHALL use the token of the user's own `gh` login and SHALL read no GitHub App credential in v2.0.0.

**Decisions**: D032

#### Scenario: The gh login is used

- **GIVEN** `gh` is logged in as one user
- **WHEN** a call is made
- **THEN** it runs under that login and no App credential is read

### Requirement: Transport: every gh call runs with a fixed environment

Every `gh` call of the transport and the login read SHALL run with `CLICOLOR_FORCE`, `GH_FORCE_TTY` and `PAGER` removed, `GH_PAGER=cat`, `NO_COLOR=1`, `GH_PROMPT_DISABLED=1` and `GH_HOST` set to the host of the call, so that no variable of the user's shell colours or pages the output, prompts, or aims the call at another host. The token and `GH_CONFIG_DIR` stay as they are.

**Decisions**: D1131, D1132

#### Scenario: A forced colour does not hide the headers

- **GIVEN** the shell holds `CLICOLOR_FORCE=1` and `GH_HOST` of another host
- **WHEN** the transport sends a call to `github.com`
- **THEN** the status, the request id and the body are read, and `gh` saw `GH_HOST=github.com`

#### Scenario: The login read has the same environment

- **GIVEN** the shell holds `GH_FORCE_TTY=1` and a pager
- **WHEN** the login is read
- **THEN** the login is returned and `gh` saw no forced TTY, no `PAGER` and `GH_PAGER=cat`
