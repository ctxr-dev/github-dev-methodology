## ADDED Requirements

### Requirement: The second token read never fails the check

The second read of `bootstrap:check` SHALL NOT fail the check, by the owner's decision of 2026-12-03: the owner keeps an admin login in the default settings folder or the keychain for other projects, and that login is a stated limit and not a refusal.

**Decisions**: D468, D472, D730

#### Scenario: A login token in the second read does not fail
- **GIVEN** the first read passes and `gh` without `GH_CONFIG_DIR` finds a `gho_` or `ghp_` token
- **WHEN** `bootstrap:check` runs
- **THEN** it does not fail: it exits 0 and prints one `warning:` line that names the default settings folder and the keychain, states the limit and names no owner step

### Requirement: The second token read warns once and states the limit

When the second read finds a classic, login or admin token, or cannot be completed, `bootstrap:check` SHALL print one `warning:` line that names the default settings folder and the keychain and states the limit: an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches that login.

**Decisions**: D468, D472, D730

#### Scenario: An admin token or an unreadable login in the second read is a warning
- **GIVEN** the first read passes and the second read finds a fine-grained token that the deploy keys list does not refuse, or cannot read its login
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 0 and prints one `warning:` line that says what the second read found and states the limit

#### Scenario: The warning is a stated limit of the owner's login
- **GIVEN** the second read finds a classic, login or admin token, or cannot be completed
- **WHEN** `bootstrap:check` runs
- **THEN** the warning names the default settings folder and the keychain, and says that an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches that login

### Requirement: A second token read with nothing to warn about prints nothing

A second read that finds no login, or a token refused the deploy keys list, SHALL print nothing.

**Decisions**: D468, D472, D730

#### Scenario: A second read that finds no login passes
- **GIVEN** the first read finds a refused fine-grained token and `gh` without `GH_CONFIG_DIR` has no login
- **WHEN** `bootstrap:check` runs
- **THEN** it reports no token problem and prints no warning

#### Scenario: A second read that finds a refused token prints nothing
- **GIVEN** the first read passes and `gh` without `GH_CONFIG_DIR` finds a `github_pat_` token that the deploy keys list refuses with HTTP 403
- **WHEN** `bootstrap:check` runs
- **THEN** it reports no token problem and prints no warning

### Requirement: Bootstrap check prints no token

`bootstrap:check` SHALL print no token, in either read and in any finding or warning.

**Decisions**: D468, D472, D730

#### Scenario: No token is printed
- **GIVEN** a first read that finds a `ghp_` token, or a second read that finds a classic, login or admin token
- **WHEN** `bootstrap:check` runs
- **THEN** its output names the class and the read, and holds no token value
