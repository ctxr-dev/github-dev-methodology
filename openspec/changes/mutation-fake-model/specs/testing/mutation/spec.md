## Purpose

The mutation runner injects known defects into the guards and proves that a test kills each one, so that a green suite cannot hide a weakened guard; it also states the rule that no test may be vacuous.

## ADDED Requirements

### Requirement: The mutation runner injects defects and each needs a failing test

`tests/mutation/run.mjs` SHALL inject the defects of a mutant table into the guards one at a time and print the report as a table; every defect MUST have a failing test that kills it.

**Decisions**: D196, D277

#### Scenario: A seeded defect is killed

- **GIVEN** a mutant table with one seeded defect
- **WHEN** `npm run mutate` runs
- **THEN** the report lists the defect as killed by a named test

### Requirement: A surviving mutant fails the mutate step

`npm run mutate` SHALL plug into the `mutate` step of the local gate and print the counts of killed and surviving mutants; a surviving mutant MUST fail the step.

**Decisions**: D277

#### Scenario: A survivor fails the step

- **GIVEN** a defect that no test kills
- **WHEN** `npm run mutate` finishes
- **THEN** it exits non-zero and the report counts one survivor

### Requirement: The mutant table covers the guard defect families

The mutant table SHALL hold a defect for each guard family the plan names: the lock decision (a deny-to-allow flip, the one-simple-command check removed), the footprint differ, the live-guard repo check, prune and lease checks, the launcher (exit-code mapping, watchdog timeout), and the secret-masking mutants of the appendix.

**Decisions**: D196, D414

#### Scenario: A removed guard is killed

- **GIVEN** the live-guard repo check removed
- **WHEN** `npm run mutate` runs
- **THEN** a test fails and the mutant is killed

### Requirement: Mutant counts in prose come from the table

A count of mutants in any text SHALL be printed from the mutant table by the runner and MUST NOT be typed by hand.

**Decisions**: D414

#### Scenario: The printed count equals the table

- **GIVEN** a mutant table of N rows
- **WHEN** the runner prints its report
- **THEN** the printed total is N

### Requirement: No test may be vacuous

Every positive guard fixture SHALL have a near miss, expected rows MUST be hand-written and never read by the code under test, and a test that passes after it checked zero items MUST fail.

**Decisions**: D196

#### Scenario: A pass over zero items fails

- **GIVEN** a guard test whose input list is empty
- **WHEN** the test runs
- **THEN** it fails and says that it checked nothing

### Requirement: Each v1 security finding that v2 could repeat has a test

Each v1 `security_scan` finding (working-tree authority config, regex-only guard, target mismatch, null CI rollup, unquoted doctor fix commands, arbitrary file publish, symlink following, leading-dash branch names, ReDoS) SHALL be checked against the v2 design, and each one the design could repeat MUST get a test.

**Decisions**: D452

#### Scenario: A repeatable finding has a test

- **GIVEN** the list of v1 findings
- **WHEN** each is checked against the design
- **THEN** every finding the design could repeat has a failing-without-guard test

### Requirement: A kill is an assertion and a row is not repeated

The runner SHALL count a mutant as killed only when a named test fails by an assertion, or by a timeout that the row declares with `timeout: true`; any other failure, and a mutated `.sh`, `.yml` or script file that does not parse, MUST be reported as broken. A table with two rows that make the same edits and name the same killers MUST be refused.

**Decisions**: D1084, D1085, D1086

#### Scenario: A crash is not a kill

- **GIVEN** a mutant whose named test throws a ReferenceError
- **WHEN** `npm run mutate` runs
- **THEN** the row is reported as broken and the step fails

### Requirement: A crashed test file says how its child ended

When the only report of a named test file is that the file crashed, the broken reason SHALL name how the child of that file ended (exit code and signal), the exit code and signal of the runner, and the last 20 lines of the stderr of the children. The runner MUST NOT retry the file.

**Decisions**: D1245, D1246

#### Scenario: An outside kill is told from a crash

- **GIVEN** a test file whose process is ended by SIGKILL
- **WHEN** `npm run mutate` judges a row that names a test of that file
- **THEN** the broken reason names signal SIGKILL and the file is not run a second time

### Requirement: A mutant id belongs to the rows of one table file

A table whose rows in two table files carry one mutant id MUST be refused, and the problem MUST name the mutant, each file and the first row of each. Rows of one table file MAY share a mutant, because that file belongs to the one change that owns it.

**Decisions**: D1323

#### Scenario: One mutant in two table files is refused

- **GIVEN** the rows `a-one` and `a-two` in one table file, and the row `b-one` in another, all with the mutant `M1`
- **WHEN** the table is loaded
- **THEN** the load fails with one problem that names `M1`, both files, and the rows `a-one` and `b-one`

### Requirement: A killer title is held by a test title of its file

The table test SHALL parse each killer file statically and refuse a killer whose title no `test`, `it`, `describe` or `suite` title of that file holds. A title with holes is held when a test spells its static text in order; a title with no static text is held only by data that the file, or a file that it names by path, holds.

**Decisions**: D1324

#### Scenario: A renamed killer title is refused

- **GIVEN** a row whose killer names the title `masks a token` in a file that holds only the title `masks a secret`
- **WHEN** the table test runs
- **THEN** it fails and names the file and the title
