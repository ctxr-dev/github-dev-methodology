## Purpose

One small template engine renders the branch name, the PR title and the PR description from a pattern with tokens and optional parts. It defines the syntax, the token names, the transforms, the cuts and caps, the checks that `init` and `doctor` run, and the one parse-back rule, so that every name that Calmer proposes is predictable and valid for git.

## ADDED Requirements

### Requirement: One engine renders the three texts with one syntax

The branch name, the PR title and the PR description SHALL be rendered by one engine under `plugins/calmer/skills/calmer/scripts/core/naming/`. `<name[:transform]>` SHALL be a required value. `[ ... ]` SHALL be an optional group that is dropped when any token inside has no value. The escapes SHALL be `\<`, `\>`, `\[`, `\]` and `\\`.

**Decisions**: D175, D176

#### Scenario: The optional group is dropped without a value
- **GIVEN** the pattern `[<type>/]<key>_<title>_-in-<repo>` and values for key, title and repo but none for type
- **WHEN** the engine renders it
- **THEN** the result has no `<type>/` part and no stray slash

#### Scenario: An escape prints the character
- **GIVEN** the pattern `\<<key>\>`
- **WHEN** the engine renders it with key `ABC-1`
- **THEN** the result is `<ABC-1>`

### Requirement: The engine knows six names and three transforms

The token names SHALL be `key`, `type`, `scope`, `title`, `repo` and `user`, with no aliases. The transforms SHALL be `lower`, `hash` (a numeric key is shown as `#42`) and `max<N>` (the text is cut at a word end). An unknown name SHALL be an error outside the description. The `hash` transform SHALL be an error in a branch pattern, because a branch name cannot hold `#`.

**Decisions**: D175, D1343

#### Scenario: A word end decides the cut
- **GIVEN** the title `add the login page` and the transform `max10`
- **WHEN** the engine renders `<title:max10>` for a PR title
- **THEN** the result is `add the`

#### Scenario: An unknown name in a branch pattern is an error
- **GIVEN** the branch pattern `<ticket>-<title>`
- **WHEN** the engine checks it
- **THEN** it reports the unknown name `ticket`

#### Scenario: A hash transform in a branch pattern is an error
- **GIVEN** the branch pattern `<type>/<key:hash>-<title>`
- **WHEN** the engine renders or checks it
- **THEN** it reports that the `hash` transform cannot be used in a branch pattern and renders no name

### Requirement: A missing value outside an optional group is an error

A token that has no value outside an optional group SHALL be an error that says `needs a value for: <name>`, for example `needs a value for: type`. Two free-text tokens SHALL NOT touch, so a pattern such as `<title><scope>` is refused.

**Decisions**: D175, D176

#### Scenario: A missing type is named
- **GIVEN** the pattern `<type>/<title>` and no type
- **WHEN** the engine renders it
- **THEN** it fails with `needs a value for: type`

#### Scenario: Two free-text tokens next to each other are refused
- **GIVEN** the pattern `<title><scope>`
- **WHEN** the engine checks it
- **THEN** it reports that the two free-text tokens touch

### Requirement: Branch values are cut and the whole branch name is capped

Branch values SHALL be cut to the characters `[A-Za-z0-9._-]`. The branch title SHALL be ASCII lowercase words joined by `-`, with the default `max60`. The PR title and the PR description SHALL keep their text. The whole branch name SHALL be capped at 244 bytes.

**Decisions**: D175

#### Scenario: A multi-byte title stays inside the cap
- **GIVEN** a title of multi-byte characters that is far longer than 244 bytes
- **WHEN** the branch name is rendered
- **THEN** the name is at most 244 bytes, contains only the allowed characters and passes `git check-ref-format --branch`

#### Scenario: A PR title keeps its text
- **GIVEN** the title `Fix the Login Page`
- **WHEN** the PR title is rendered with the default pattern
- **THEN** the title text keeps its capitals and spaces

### Requirement: A rendered branch that exists for another key gets a suffix

When a rendered branch name already exists for another key, the engine SHALL add the suffix `-2` to it.

**Decisions**: D175

#### Scenario: A collision between two keys
- **GIVEN** the branch `fix-login` exists for key `ABC-1`
- **WHEN** the name `fix-login` is rendered for key `ABC-2`
- **THEN** the result is `fix-login-2`

### Requirement: Parse-back is the key finder and nothing else

Parse-back SHALL be only the `naming.key_pattern` finder run over the branch name. Two different keys in one name SHALL mean ambiguous, and Calmer SHALL ask. A parsed key SHALL be a hint and never identity.

**Decisions**: D175, D173

#### Scenario: Two keys in one name are ambiguous
- **GIVEN** the branch `ABC-1-and-ABC-2-fix` and a key pattern that finds both
- **WHEN** the finder runs
- **THEN** it reports the name as ambiguous and the caller asks

#### Scenario: One key and no key
- **GIVEN** the branches `ABC-1-fix` and `cleanup`
- **WHEN** the finder runs on each
- **THEN** the first gives the hint `ABC-1` and the second gives no key

### Requirement: Init and doctor render four previews and check each branch

`init` and `doctor` SHALL render four previews: all values, no key, no type and a very long title. For each branch preview they SHALL run `git check-ref-format --branch`, apply the 244-byte limit and parse the name back.

**Decisions**: D175

#### Scenario: A pattern that renders an invalid ref is reported
- **GIVEN** a user pattern whose preview with the long title is not a valid ref name
- **WHEN** `doctor` runs the checks
- **THEN** it reports the failing preview and the reason

### Requirement: Init and doctor warn about risky names

`init` and `doctor` SHALL warn about a shell- or URL-unsafe character, a lower-case key with a Jira-style tracker, no key when a key is required, `_` under Conventional Branch, a title without `type:` under squash or rebase, and a title over 256 characters.

**Decisions**: D175

#### Scenario: A squash merge needs a typed title
- **GIVEN** squash merging and a PR title pattern with no `type:` part
- **WHEN** `init` checks the pattern
- **THEN** it warns that the title has no `type:`

### Requirement: A tracker makes the key required and Conventional Branch is read from the pattern

`doctor` SHALL treat a task key as required when `tracker.kind` is not `none`, and SHALL read Conventional Branch from the prefix of the pattern itself (`feature/`, `bugfix/`, `hotfix/`, `release/` or `chore/`). The flags `--key-required` and `--conventional-branch` of the hidden `calmer naming check` stay explicit overrides.

**Decisions**: D175, D754

#### Scenario: A tracker and a branch pattern with no key
- **GIVEN** `tracker.kind` is `github` and a branch pattern with no `<key>`
- **WHEN** `doctor` checks the pattern
- **THEN** it warns that the pattern has no `<key>` although the project needs a task key in the name

#### Scenario: No tracker and no key warning
- **GIVEN** `tracker.kind` is `none` and the same branch pattern
- **WHEN** `doctor` checks the pattern
- **THEN** it gives no key warning
