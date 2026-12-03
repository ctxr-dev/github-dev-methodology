## MODIFIED Requirements

### Requirement: Bootstrap check reads the token class twice

Outside a contributor's clone, `bootstrap:check` SHALL read the `gh` token class twice, by the prefix of `gh auth token`: as the environment is set, then without `GH_CONFIG_DIR`, `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN` and `GITHUB_ENTERPRISE_TOKEN`. The first read SHALL exit 1 unless it finds a fine-grained token (`github_pat_`) refused the deploy keys list of the origin repository (HTTP 403); a classic or login token fails it. The second read SHALL NOT fail the check, by the owner's decision of 2026-12-03: the owner keeps an admin login in the default settings folder or the keychain for other projects, and that login is a stated limit and not a refusal. When the second read finds a classic, login or admin token, or cannot be completed, it SHALL print one `warning:` line that names the default settings folder and the keychain and states the limit: an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches that login. A second read that finds no login, or a token refused the deploy keys list, prints nothing. No token is printed.

**Decisions**: D468, D472, D730

#### Scenario: A fine-grained token that is refused the Administration call passes

- **GIVEN** both reads find a `github_pat_` token and the deploy keys list of the origin repository answers HTTP 403
- **WHEN** `bootstrap:check` runs
- **THEN** it reports no token problem and prints no warning

#### Scenario: A classic token fails

- **GIVEN** the first read finds a `ghp_` token
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1, names the first read and the class, makes no Administration call for it and prints no token

#### Scenario: A second read that finds no login passes

- **GIVEN** the first read finds a refused fine-grained token and `gh` without `GH_CONFIG_DIR` has no login
- **WHEN** `bootstrap:check` runs
- **THEN** it reports no token problem and prints no warning

#### Scenario: A login token in the second read fails

- **GIVEN** the first read passes and `gh` without `GH_CONFIG_DIR` finds a `gho_` or `ghp_` token
- **WHEN** `bootstrap:check` runs
- **THEN** it does not fail: it exits 0 and prints one `warning:` line that names the default settings folder and the keychain, states the limit and names no owner step

#### Scenario: A token that is allowed the Administration call fails

- **GIVEN** the first read finds a fine-grained token and the deploy keys list answers HTTP 200
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1 and says that the token has the Administration permission

#### Scenario: An answer that is not a refusal fails

- **GIVEN** the first read finds a fine-grained token and the deploy keys list answers HTTP 404, a rate limit or no status
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 1 and says that the token was not shown to lack the Administration permission

#### Scenario: An admin token or an unreadable login in the second read is a warning

- **GIVEN** the first read passes and the second read finds a fine-grained token that the deploy keys list does not refuse, or cannot read its login
- **WHEN** `bootstrap:check` runs
- **THEN** it exits 0 and prints one `warning:` line that says what the second read found and states the limit
