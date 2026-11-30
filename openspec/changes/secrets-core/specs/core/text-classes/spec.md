## Purpose

The text-class module is the one place where Calmer decides which characters are refused in text that people or models read: control, format, separator, private-use and unassigned characters, odd spaces and runaway combining marks. It reads a table generated once from a pinned Unicode version, so that the posted-text filter and the ref-name printer share one rule set and no Unicode property escape ships in them.

## ADDED Requirements

### Requirement: One class module serves every text filter

`text-classes.mjs` SHALL be the one module that loads the class table and exposes `classify(char)` and the rules built on it; the posted-text filter and `refname.mjs` SHALL import it, and each keeps its own grammar or style data.

**Decisions**: D396

#### Scenario: Two filters, one table

- **GIVEN** the posted-text filter and the ref-name printer
- **WHEN** both refuse a character
- **THEN** both took the decision from `text-classes.mjs`

### Requirement: The class table is generated data and never a Unicode property escape

The class table SHALL be the data file `plugins/calmer/skills/calmer/assets/data/unicode-classes.json`, generated once from the pinned Unicode version by `tests/tools/gen/unicode-classes.mjs`; the module SHALL read it and no file SHALL use `\p{…}`. The repo rule SHALL find no `\p{…}` in `text-classes.mjs`, `posted-text.mjs` or `refname.mjs` where they exist, and SHALL fail when `text-classes.mjs` does not exist.

**Decisions**: D373, D396, D407

#### Scenario: A property escape is added

- **GIVEN** a `\p{L}` in `refname.mjs`
- **WHEN** the repo rule runs
- **THEN** the rule fails and names the file

### Requirement: The module refuses control, format, separator, private-use and unassigned characters and odd spaces

The module SHALL refuse the Unicode classes Cc, Cf, Zl, Zp, Co and Cn and every space other than U+0020; a no-break space and U+2000 SHALL be refused and U+0020 SHALL pass.

**Decisions**: D364, D396

#### Scenario: A bidirectional override

- **GIVEN** a text that holds U+202E
- **WHEN** the module filters it
- **THEN** the text is refused and U+202E is written as `\u202e`

### Requirement: Combining marks are capped at four and joiners need letters

A base character with 4 combining marks SHALL pass and one with 5 SHALL be refused; U+200C and U+200D SHALL pass between two letters (including Persian text) and inside an emoji sequence and SHALL be refused elsewhere.

**Decisions**: D364, D374

#### Scenario: A joiner between Persian letters

- **GIVEN** U+200C between two Persian letters, and the same character after a space
- **WHEN** the module filters both
- **THEN** the first passes and the second is refused

### Requirement: The module applies its rules to a text and escapes a refused character

The module SHALL provide one function that applies the rules to a text and one that writes a refused character as a `\u` escape, so that a case on a ref name with U+202E runs on the module in wave 1 and on `refname.mjs` in wave 2.

**Decisions**: D707, D396

#### Scenario: A refused character is escaped

- **GIVEN** a ref name with U+202E
- **WHEN** the escape function runs
- **THEN** the output holds `\u202e` and no raw U+202E

### Requirement: Plain punctuation is the Unicode class P

The module SHALL hold "plain punctuation" as the Unicode class P, so that other scripts keep their own marks, and SHALL refuse every symbol (class S: `<`, `>`, the backtick, `$`, `+`, `=`) and every emoji, together with `[`, `]`, `\` and the pair `&#`.

**Decisions**: D715

#### Scenario: A backtick in a reply line

- **GIVEN** a free line that holds a backtick
- **WHEN** the plain-punctuation rule runs
- **THEN** the line is refused

### Requirement: The table is checked against pinned samples and its staleness runs on one leg

The table SHALL equal the pinned fixture of class samples (U+0000, U+200B, U+2028, U+2029, U+E000, U+0378, U+00A0, U+0301, U+0041, U+1F600 and more) on every Node leg; the staleness test SHALL run only where `process.versions.unicode` equals the pinned version, and the gate record SHALL name that leg, while other legs run the filter cases.

**Decisions**: D373, D381

#### Scenario: A leg with another Unicode version

- **GIVEN** a Node leg whose `process.versions.unicode` differs from the pin
- **WHEN** the tests run
- **THEN** the staleness test is skipped, the sample and filter cases run and the gate record names the leg that ran the staleness test
