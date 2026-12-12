## MODIFIED Requirements

### Requirement: Check runs the steps on an export and records counts from reports

`npm run check` SHALL run `unit`, `e2e`, `openspec`, `mutate`, `e2e:clients`, `e2e:live` and `plugin` (`--strict`) in a `git archive` export of `HEAD` after comparing each exported blob id with `git ls-tree`, and SHALL take each count from a report, never the console, except `e2e:clients` and `e2e:live`, which report by exit code (0 pass, 3 `notRun` as `unavailable: <first output line>`, else fail); a missing `e2e` or `mutate` script SHALL be `absent`, any other step that cannot run `notRun`.

**Decisions**: D277, D600, D1113

#### Scenario: An export that differs from the tree is refused

- **GIVEN** `.gitattributes` marks a tracked file `export-ignore`
- **WHEN** `npm run check` runs
- **THEN** it exits 1, names the file and runs no step

#### Scenario: A missing e2e script is absent

- **GIVEN** `package.json` has no `e2e` script
- **WHEN** `npm run check` runs
- **THEN** the record lists `e2e` as `absent` and `verify` accepts it for a push

#### Scenario: A step that cannot run leaves a partial record

- **GIVEN** `claude` is not installed
- **WHEN** `npm run check` runs
- **THEN** `plugin` is recorded `notRun`, the command exits 1 and `verify` refuses the record

#### Scenario: A runner that exits 3 is unavailable

- **GIVEN** the `e2e:live` script exits 3 and prints `no token` first
- **WHEN** `npm run check` runs
- **THEN** the record lists `e2e:live` as `notRun` with `unavailable: no token`, the output says `e2e:live: unavailable (no token)` and the command exits 0

#### Scenario: A runner that fails is a failure

- **GIVEN** the `e2e:clients` script exits 1
- **WHEN** `npm run check` runs
- **THEN** the record lists `e2e:clients` with `failed` 1 and the command exits 1

#### Scenario: A manifest that only warns fails the plugin step

- **GIVEN** a `claude` that exits 0 for `claude plugin validate <target>` and exits 1 when `--strict` is added, because the manifest holds a warning
- **WHEN** `npm run check` runs the `plugin` step
- **THEN** the step records `failed` for each target that exits 1 and the command exits 1

#### Scenario: Every target is validated strictly

- **GIVEN** one plugin folder and the marketplace catalog at the root
- **WHEN** `npm run check` runs the `plugin` step
- **THEN** `claude plugin validate --strict` runs once for the folder and once for the catalog
