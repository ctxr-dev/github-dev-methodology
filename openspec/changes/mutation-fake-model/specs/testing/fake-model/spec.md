## Purpose

The fake-model server lets the real clients run their real hooks against scripted tool calls with no model call and no cost, so that deny, ask, context and masking can be proven per client.

## ADDED Requirements

### Requirement: The fake-model server answers two APIs

`tests/helpers/fake-model/` SHALL hold a server of about 50 lines of `node:http` per API: Anthropic messages for Claude and OMP, OpenAI responses for Codex. The client SHALL talk to `127.0.0.1:<port>` with a dummy key, the server scripts the tool calls and the real hook decides.

**Decisions**: D180

#### Scenario: The hook decides

- **GIVEN** a scripted tool call from the server
- **WHEN** the client runs it through its real hook
- **THEN** the hook's answer, not the server, decides the outcome

### Requirement: The Claude proof uses a fixed command line

The Claude proof SHALL run `claude -p … --output-format stream-json --verbose --include-hook-events --allowedTools Bash` with `ANTHROPIC_API_KEY=dummy`, `ANTHROPIC_BASE_URL` set to the server and `CLAUDE_CONFIG_DIR` set to a temp folder, the plugin through `--plugin-dir`, and MUST NOT use `--bare`.

**Decisions**: D180

#### Scenario: The plugin loads through plugin-dir

- **GIVEN** the fake-model server and a temp config folder
- **WHEN** the Claude proof starts
- **THEN** the hook events of the plugin appear in the stream

### Requirement: The OMP proof uses a models.yml provider

The OMP proof SHALL run with `PI_CODING_AGENT_DIR` set to a temp folder holding a models.yml provider, and the command `omp -p --mode json --no-session --model stub/stub-model -e <extension>`.

**Decisions**: D180

#### Scenario: OMP talks to the stub

- **GIVEN** a temp agent folder with a stub provider
- **WHEN** the OMP proof starts
- **THEN** the model calls reach the fake-model server

### Requirement: The proof covers the deny, the context and the canary per client

The fake-model proof SHALL show, per client, that a deny and an ask reach the model as errors, that the SessionStart context has the expected length and key lines, and that the canary stamp is written.

**Decisions**: D180

#### Scenario: A deny reaches the model

- **GIVEN** a scripted call that the hook denies
- **WHEN** the proof runs the client
- **THEN** the model receives an error and the canary stamp exists

### Requirement: The proof records what ask does where it cannot prompt

The proof SHALL record what `ask` does under Claude `bypassPermissions` and `-p`, under OMP without a UI and under Codex `exec`.

**Decisions**: D180

#### Scenario: Each non-prompting case is recorded

- **GIVEN** an ask decision in each of the three settings
- **WHEN** the proof runs
- **THEN** the result of each setting is written to the record

### Requirement: The Codex proof is a hook that fires with the plugin hooks trusted in /hooks

The Codex proof SHALL show that a hook fires on Codex with its plugin hooks trusted in `/hooks`, and it MUST NOT depend on a Codex version floor. A hook that does not fire on trusted hooks MUST fail the run, and the proof gates the release.

**Decisions**: D201, D218, D743

#### Scenario: An unproven Codex hook fails

- **GIVEN** a Codex client with its plugin hooks trusted in `/hooks` whose hook never fires
- **WHEN** the Codex proof runs
- **THEN** the run fails

### Requirement: A Codex hook without a trust record is named as untrusted

Codex skips a hook that has no trust record until the owner trusts it in `/hooks`, and the owner trusts the plugin hooks again after every plugin update. The interactive CLI warns at startup and `codex exec` prints none. The Codex proof MUST therefore name a missing trust as the reason of a failed run and never report it as a Codex defect; the note of the smoke on Codex says the same.

**Decisions**: D201, D218, D1305

#### Scenario: An untrusted Codex hook is named as untrusted

- **GIVEN** a Codex client whose plugin hooks have no trust record
- **WHEN** the Codex proof runs
- **THEN** the run fails with the missing trust as its reason and asks the owner to trust the plugin hooks in `/hooks`

#### Scenario: The smoke note on Codex says what Codex does with an untrusted hook

- **GIVEN** the fake-model smoke on Codex
- **WHEN** it prints its note
- **THEN** the note says that a Codex hook fires only with the plugin hooks trusted in `/hooks`, that Codex skips an untrusted hook until it is trusted, and that the interactive CLI warns at startup and `codex exec` prints none

### Requirement: Request bodies are recorded and a seeded token never reaches the model

The server SHALL record every request body, and a test SHALL assert that a seeded token in a tool result never reaches it on Claude and OMP, seeding one tier-1 token and one contextual-only token. On Codex the record MUST state whether it did and is never a green.

**Decisions**: D300, D450

#### Scenario: A tool-result token is masked

- **GIVEN** a tier-1 token and a contextual-only token seeded in a tool result
- **WHEN** the next model request is recorded
- **THEN** neither token appears in the body on Claude and OMP
