## MODIFIED Requirements

### Requirement: The barrier against the agent is on the server

The README SHALL state that the owner-merge list is protected only by `npm run merge` and the pre-push hook on this machine, and where the credential guarantee ends: the check covers the agent's `gh` settings folder (`GH_CONFIG_DIR`) and the environment, and the default `gh` folder and the keychain are only warned about, so an agent that leaves `GH_CONFIG_DIR` reaches the owner's login there, and no further.

**Decisions**: D468, D481, D488, D746

#### Scenario: The limit is stated where users read it

- **GIVEN** the README after the release
- **WHEN** a reader looks for the limits of the agent token
- **THEN** it finds the owner-merge sentence and the reach of the credential guarantee, with the default `gh` folder and the keychain named as warned about and not protected
- **AND** it says that the check covers the agent's `gh` settings folder (`GH_CONFIG_DIR`) and the environment, and that an agent that leaves `GH_CONFIG_DIR` reaches the owner's login in the default folder or the keychain, and no further
