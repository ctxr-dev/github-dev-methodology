## MODIFIED Requirements

### Requirement: The barrier against the agent is on the server

The agent SHALL use a fine-grained token limited to this repository and its sandbox, with no Administration, Environments, Deployments, Workflows, Secrets or Variables permission. The README SHALL state that `npm run merge` and the pre-push hook protect the owner-merge list on this machine only, and that the credential check covers the agent's `gh` folder and the environment, while the default `gh` folder and the keychain are a warned, stated limit.

**Decisions**: D468, D481, D488, D746

#### Scenario: The limit is stated where users read it

- **GIVEN** the README after the release
- **WHEN** a reader looks for the limits of the agent token
- **THEN** it finds the owner-merge sentence and the reach of the credential guarantee, with the default `gh` folder and the keychain named as warned about and not protected
- **AND** it says that the check covers the agent's `gh` settings folder (`GH_CONFIG_DIR`) and the environment, and that an agent that leaves `GH_CONFIG_DIR` reaches the owner's login in the default folder or the keychain, and no further
- **AND** it says that the owner may keep an admin login there for other projects, and that this is a stated limit and not a refusal
