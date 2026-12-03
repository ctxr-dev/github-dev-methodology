## Purpose

The pattern data is refreshed by a maintainer on a normal Calmer work item, never at a user's run time. One tool fetches pinned sources, converts their rules to JavaScript, gates them on licence, examples, speed, recall, false matches and size, and writes the shards, the manifest and the notices; a self-healing contract and the release check keep the data honest and fresh.

## ADDED Requirements

### Requirement: Refresh is a maintainer-run tool outside the plugin and outside check

`npm run secrets:refresh` SHALL run `tests/tools/secrets/refresh.mjs` (with convert.mjs, licence.mjs and sweep.mjs beside it); it SHALL be the one script that uses the network, SHALL run monthly on the maintainer's machine as a normal Calmer work item with a pull request, and SHALL be no part of `check` and no part of the shipped plugin.

**Decisions**: D306, D614

#### Scenario: A user installs the plugin

- **GIVEN** an installed plugin
- **WHEN** it runs any command
- **THEN** no network step for patterns runs and the refresh tool is not in the plugin

### Requirement: The licence gate admits MIT and Apache-2.0 data and refuses the rest

Refresh SHALL refuse a source whose SPDX licence is not MIT or Apache-2.0; it SHALL never bundle TruffleHog (AGPL), secrets-patterns-db (CC-BY-SA), the Semgrep rules, GitGuardian or GitHub's partner patterns.

**Decisions**: D304, D306

#### Scenario: An AGPL source

- **GIVEN** a source with an AGPL-3.0 licence
- **WHEN** refresh runs
- **THEN** it refuses the source and writes nothing

### Requirement: Ten sources are bundled as data and none as a dependency

The shipped dataset SHALL come from Betterleaks, gitleaks, Kingfisher, Titus, Nosey Parker, Trivy, secretlint, Veles (selected detectors), CredSweeper (anchored rules only) and Microsoft security-utilities, plus Calmer's own rules; the manifest SHALL list them as `requiredSources`, and no npm package and no network at run time SHALL be used.

**Decisions**: D304, D315

#### Scenario: A required source is missing

- **GIVEN** a manifest that lacks Betterleaks
- **WHEN** the contract runs
- **THEN** it fails

### Requirement: Sources are pinned and the converter never runs fetched code

Each source SHALL be pinned by a full commit SHA; manifest.json SHALL record each source's commit and each file's sha256; the converter SHALL only parse text and never run fetched code.

**Decisions**: D306, D452

#### Scenario: A source holds a script

- **GIVEN** a fixture source with a `.js` file
- **WHEN** refresh converts it
- **THEN** the file is not run

### Requirement: The converter turns foreign regular-expression syntax into JavaScript

The converter SHALL handle RE2, Rust, .NET and Python syntax: `\z`, POSIX classes, `(?P<n>)`, `(?x)` and the scoped `(?i:)` (expanded at build time); it SHALL make possessive quantifiers greedy.

**Decisions**: D304, D306

#### Scenario: A scoped flag

- **GIVEN** a rule with `(?i:abc)`
- **WHEN** it is converted
- **THEN** the JavaScript rule matches `ABC` and needs no modifier support

### Requirement: A rule whose own examples fail the round trip is refused

Refresh SHALL refuse a rule whose own examples do not match after conversion, and the generated shards SHALL match every example of dataset v0.

A rule that has no example upstream SHALL get one example that refresh builds from the rule's own regular expression. Such a sampled example proves only that the rule compiles and matches its own sample; it does not show that the rule finds a real secret. The report and the manifest SHALL count the upstream and the sampled examples of each source.

**Decisions**: D306, D612

#### Scenario: A converted rule misses its example

- **GIVEN** a rule that no longer matches its example
- **WHEN** refresh runs
- **THEN** it refuses the rule

### Requirement: A slow pattern is refused

Refresh SHALL refuse a pattern that takes more than 200 ms on 4 KB, and SHALL NOT rely on a V8 flag for ReDoS.

**Decisions**: D306, D452

#### Scenario: A catastrophic regex

- **GIVEN** a pattern that hangs on 4 KB
- **WHEN** the sweep runs
- **THEN** the pattern is dropped and the report names it

### Requirement: Recall, false matches and size are gated

Refresh SHALL refuse a set that is below the recall floors of `tests/secrets/corpus.mjs`, over 600 KB, or that false-matches above the limit on the 13.8 MB normal-text corpus.

**Decisions**: D306

#### Scenario: A set over 600 KB

- **GIVEN** a converted set of 700 KB
- **WHEN** refresh runs
- **THEN** it refuses the set

### Requirement: Refresh prints a diff report and probes GitHub's list at dev time only

Refresh SHALL print a per-source diff report for the pull request and SHALL diff GitHub's public list of secret types by type id as a drift probe; no user's machine SHALL read that list.

**Decisions**: D306

#### Scenario: A new GitHub secret type

- **GIVEN** a type id in GitHub's list with no matching rule
- **WHEN** refresh runs
- **THEN** the report lists the id and nothing is fetched at run time

### Requirement: The generated data keeps the 300-line rule and its notices

Refresh SHALL write shards of at most 250 lines, manifest.json (per source `name`, `spdx`, `ref`, `retrievedAt`, `rules`, `sha256`, plus `datasetSha256` over the shards in name order, `generatedAt`, `ruleCount` and `requiredSources`), prefixes.json, a `notices` folder (the MIT and Apache-2.0 texts, each Apache NOTICE file and the sentence "converted to JavaScript regular expressions") and copy.json with the ten masker texts; Calmer's own code SHALL stay MIT.

**Decisions**: D308, D613

#### Scenario: A manifest whose hash differs

- **GIVEN** a manifest whose `datasetSha256` differs from the loader's digest
- **WHEN** the data test runs
- **THEN** the test fails

### Requirement: The masker's ten copy texts equal the approved fixture

copy.json SHALL hold the deny text (the rule's label, length and line number, no preview), the ask text (no key name), the Codex addition (`calmer secrets allow <id>` in the user's own terminal), the "cannot check" text, the YES question, the write-guard reason, the contextual and unresolved-carrier reasons, the stale-data warning, the refusal of `secrets allow` under a client and the cut and too-large notices, and each SHALL equal the approved copy fixture.

**Decisions**: D305, D308

#### Scenario: A text is edited

- **GIVEN** a changed text in copy.json
- **WHEN** the copy test runs
- **THEN** it fails until the approved fixture changes

### Requirement: The pattern-data contract is an in-process check that never fails on age

`secrets.pattern-data` SHALL be a contract row of kind `data`, run in the session and doctor tiers by status.mjs: it SHALL pass when the manifest hash equals the data, every required source is present and there are at least 1,000 rules; the age SHALL be a warning at 60 days and a loud warning at 120 and never a failure; it SHALL have no `lock` field and no GitHub probe.

**Decisions**: D306, D621

#### Scenario: A 90-day-old list

- **GIVEN** a dataset whose manifest is 90 days old
- **WHEN** the contract runs
- **THEN** it passes with a warning that says the list is old

### Requirement: validate release refuses data older than 60 days

`validate release` SHALL refuse a dataset older than 60 days at the tag, so that no release ships a warning; a refresh pull request MAY be needed before the tag.

**Decisions**: D624, D631

#### Scenario: A tag with a 70-day-old dataset

- **GIVEN** a dataset whose manifest is 70 days old
- **WHEN** `validate release` runs
- **THEN** it fails and names the age
