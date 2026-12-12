## ADDED Requirements

### Requirement: The agent token is fine-grained and narrow

The agent SHALL use a fine-grained token limited to this repository and its sandbox, with no Administration, Environments, Deployments, Workflows, Secrets or Variables permission.

**Decisions**: D468, D481, D488, D746

#### Scenario: The agent token carries none of the barred permissions
- **GIVEN** the token that the agent uses
- **WHEN** its class and permissions are read
- **THEN** it is a fine-grained token limited to this repository and its sandbox
- **AND** it has no Administration, Environments, Deployments, Workflows, Secrets or Variables permission

### Requirement: The owner's admin login in the default folder is a stated limit

The owner may keep an admin login in the default `gh` folder or the keychain for other projects; that login SHALL be a stated limit and not a refusal.

**Decisions**: D468, D481, D488, D746

#### Scenario: The owner's admin login is a stated limit
- **GIVEN** an admin login in the default `gh` folder or the keychain, kept by the owner for other projects
- **WHEN** a reader looks for the limits of the agent token in the README
- **THEN** it says that the owner may keep that login, and that this is a stated limit and not a refusal
