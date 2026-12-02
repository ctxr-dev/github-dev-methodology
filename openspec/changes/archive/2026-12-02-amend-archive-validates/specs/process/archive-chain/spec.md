## MODIFIED Requirements

### Requirement: The main specs are re-read after the archive

After `openspec archive` the script SHALL read the main spec of each capability in the delta and require every ADDED and MODIFIED requirement block, from its header to its last non-blank line, to be byte-identical to the delta block and every REMOVED requirement to be absent. When that holds, it SHALL run `openspec validate <capability> --strict --type spec` for each capability of the delta and require exit 0.

**Decisions**: D261, D266

#### Scenario: A skipped spec update is caught

- **GIVEN** OpenSpec exits 0 and leaves the main spec without the ADDED requirement
- **WHEN** the script re-reads the main spec
- **THEN** it exits 1 with `the ADDED requirement "Alpha" is not in the main spec` and writes no receipt

#### Scenario: A block that differs from the delta is caught

- **GIVEN** OpenSpec writes a MODIFIED block whose text differs from the delta
- **WHEN** the script re-reads the main spec
- **THEN** it exits 1 with `the MODIFIED requirement "Alpha" differs from the delta`

#### Scenario: A REMOVED requirement that stays is caught

- **GIVEN** OpenSpec leaves a REMOVED requirement in the main spec
- **WHEN** the script re-reads the main spec
- **THEN** it exits 1 with `the REMOVED requirement "Alpha" is still in the main spec`

#### Scenario: A merged spec that the strict validation rejects is caught

- **GIVEN** OpenSpec merges a delta into a main spec and `openspec validate process/alpha --strict --type spec` exits 1, for example because a requirement text is longer than 500 characters
- **WHEN** the script validates the merged spec
- **THEN** it exits 1 with `openspec validate process/alpha --strict --type spec failed (exit 1)`, restores `openspec/` and writes no receipt

#### Scenario: A failed re-read skips the validation

- **GIVEN** the re-read of a capability finds a block that differs from the delta
- **WHEN** the script reports the failure
- **THEN** it runs no `openspec validate` on a merged spec
