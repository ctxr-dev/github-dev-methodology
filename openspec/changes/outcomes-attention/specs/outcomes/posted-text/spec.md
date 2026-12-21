## Purpose

Every text that Calmer or its agent posts, a review reply, a pull request description or an issue comment, must read like a short note from a person. This capability holds the one validator for such text, `checkPostedText`, the text filter that all posted text passes, and the template lint, so that one seeded failing text proves both the run-time path and the lint path.

## ADDED Requirements

### Requirement: Posted text reads like a short note from a person

Every text that Calmer or its agent posts SHALL use plain words, only what is necessary, no capitals for emphasis, no filler and no detail nobody asked for. The skill SHALL say so and tell the agent to use an installed plain-language skill for these texts when one exists.

**Decisions**: D227

#### Scenario: The skill names the rule

- **GIVEN** the generated skill text
- **WHEN** the posted-text section is read
- **THEN** it states the style and names the plain-language skill rule

### Requirement: One function checks every posted text

`checkPostedText(text, rules)` in the posted-text module SHALL be the one validator, with its rules as data in the style file of the posted assets. The run-time grammar and the template lint both call it, so one seeded failing text (capitals, filler, a long sentence) fails both paths.

**Decisions**: D227, D251

#### Scenario: One seeded text fails both paths

- **GIVEN** a seeded template text with capitals, filler and a long sentence
- **WHEN** the runtime grammar and the template lint each check it
- **THEN** both fail

### Requirement: A secret is refused before the style rules run

`checkPostedText` SHALL call `assertSendable` first, so a text that holds a secret is refused before any style rule runs.

**Decisions**: D227

#### Scenario: A seeded token is refused first

- **GIVEN** a text that holds a seeded token and also breaks a style rule
- **WHEN** it is checked
- **THEN** the refusal is the secret one

### Requirement: The style rules are cheap and deterministic

The check SHALL apply a length limit per template, and refuse a word of four or more capital letters outside an allowlist, an exclamation mark, an emoji, a filler opener and a long sentence. There is no model-graded check.

**Decisions**: D227

#### Scenario: A shouted word fails

- **GIVEN** a reply with the word "IMPORTANT"
- **WHEN** it is checked
- **THEN** it fails the capitals rule

### Requirement: References are markdown links to this repository

A commit, a file and line, a pull request or an issue SHALL always be a markdown link to this repository's address built by `changeHost.refUrl`, never bare text. A URL to anywhere else, an `@mention` of a third party and fenced code are failures; the reference patterns are data in the style file.

**Decisions**: D227, D251

#### Scenario: A bare issue number fails

- **GIVEN** a text with `#12` and no link
- **WHEN** it is checked
- **THEN** it fails

### Requirement: Autolink and entity forms are refused or rewritten

The reply grammar SHALL refuse the named and numeric references `&[#A-Za-z0-9]+;`, and the style file SHALL add `www.`, a bare e-mail address, `mailto:`, `GH-<n>` and `owner/repo#<n>` to the autolink forms that it refuses or rewrites. A same-repo URL is judged on its WHATWG-normalised path.

**Decisions**: D251, D442

#### Scenario: A dot-segment path is not this repository

- **GIVEN** a URL on this repository's host whose normalised path leaves the repository
- **WHEN** it is checked
- **THEN** it is refused

### Requirement: The contribution rule set serves contribute send

A second rule set, `contribution`, in the same style file SHALL serve `contribute send` for its pull request and issue text: it allows links to the upstream repository and to the changelog link of the drift row only, one fenced block of at most 20 lines (the tool output) and nothing else fenced, and it requires the AI line. Every other rule applies unchanged.

**Decisions**: D227

#### Scenario: A second fenced block is refused

- **GIVEN** a contribution text with two fenced blocks
- **WHEN** it is checked under `contribution`
- **THEN** it fails

### Requirement: The template lint covers every shipped text

The lint `tests/tools/lint-posted-text.mjs` SHALL cover the posted assets (the reply templates, linted as rendered with sample values; a claim is an assignee change and a lease is a local record, so no claim or lease text is posted) and the default pull request description template (rendered by the naming engine with and without a work key), and run in `npm test`. `pr round` runs the same check on every reply at run time.

**Decisions**: D227

#### Scenario: A template that breaks a rule fails the test run

- **GIVEN** a posted template that holds an exclamation mark
- **WHEN** `npm test` runs
- **THEN** the lint fails and names the template

### Requirement: Posted text is normalised to LF and NFC

The text filter SHALL turn CRLF into LF and then the text into NFC, so that the preview, the digest and the posted bytes are one text.

**Decisions**: D353, D442

#### Scenario: NFD text is stored as NFC

- **GIVEN** a reply in NFD form
- **WHEN** it is composed
- **THEN** the preview, the digest and the posted bytes are the NFC form

### Requirement: The filter refuses control, format and private characters

The filter SHALL refuse a character of the Unicode classes Cc (the line feed excepted, so a tab and a lone CR are refused), Cf, Zl, Zp, Co or Cn, any space but U+0020, and a base character with more than 4 combining marks. Letters, digits and punctuation of any language stay allowed; U+200C and U+200D are allowed only between two letters or emoji.

**Decisions**: D353, D442

#### Scenario: A right-to-left override is refused

- **GIVEN** a reply holding U+202E
- **WHEN** it is checked
- **THEN** it is refused and the character is named

#### Scenario: A Persian text passes

- **GIVEN** a Persian sentence with U+200C between two letters
- **WHEN** it is checked
- **THEN** it passes

### Requirement: Character classes come from one shared module

The classes and the three context rules (combining marks, U+200C and U+200D, spaces) SHALL come from the one module that every Calmer text filter shares, its table shipped as data; the posted-text module imports it and keeps the style file and the grammar. No file of the filter uses `\p{…}`, so a character gets one class on every supported Node.

**Decisions**: D353, D715

#### Scenario: A property escape is banned

- **GIVEN** the source of the filter files
- **WHEN** the repo-rules test scans them for `\p{`
- **THEN** it finds none

### Requirement: The folded copy is judged and the NFC original is posted

The URL, `gh`-text, `@mention` and fence rules SHALL also run on an NFKC-folded copy, so that fullwidth `ｇｈ` and `＠` cannot slip past, and the NFC original is what is posted.

**Decisions**: D353, D442

#### Scenario: A fullwidth at-sign is refused

- **GIVEN** a reply with a fullwidth `＠` mention of a third party
- **WHEN** it is checked
- **THEN** the folded lint refuses it

### Requirement: An NFC form that differs between Node versions is refused

The NFC form comes from the running Node. A text whose NFC form differs between two Node versions SHALL fail the digest re-check of the answer and be refused with a new preview.

**Decisions**: D353

#### Scenario: A stubbed normalize differs

- **GIVEN** a stubbed `normalize` that returns another form at apply time
- **WHEN** the digest is re-checked
- **THEN** the apply is refused with a new preview

### Requirement: The text filter states its limits

The README and `doctor` SHALL state, in the same words, that the filter does not catch a Cyrillic or Greek lookalike letter or an invisible code point that is a letter or a mark (the Hangul fillers and the others that a test lists), that only a reply refuses the blank Braille cell U+2800 to U+28FF, and that a character that a newer Unicode version assigns is refused as unassigned on every Node until the table is generated again at a release.

**Decisions**: D353, D1143

#### Scenario: The limit names the invisible code points

- **GIVEN** the README and the doctor limit lines
- **WHEN** the test runs the filter over each code point that they name
- **THEN** each passes, the Braille range is refused in a reply only, and an unnamed invisible code point that passes fails the test

### Requirement: Free text outside pr round is not machine-checked for meaning

A text that the agent writes freely outside `pr round` SHALL be scanned for secrets, and for private strings when it goes to the upstream of a contribution, and is not machine-checked for what it says. The question for a text that comes from a file shows the command and not the text. The README and `doctor` state this.

**Decisions**: D227, D486

#### Scenario: A file text shows the command

- **GIVEN** a post whose body comes from a file
- **WHEN** the native question is built
- **THEN** it shows the command and tells the user to read the file first

### Requirement: The contribute title and body keep their own filter

The title and body of `contribute send` SHALL keep the text filter of `contribute`, which allows markdown and fenced code, and get the other rules: text first, counts and digest last, both limits, and the refusal under a client ancestor. The free-line rules apply to the reply lines of `pr round`.

**Decisions**: D716, D353

#### Scenario: Markdown passes in a contribute body

- **GIVEN** a contribute body with a markdown list
- **WHEN** it is checked under the contribute filter
- **THEN** it passes and the same list is refused as a reply line

### Requirement: An abbreviation or a dotted name does not end a sentence

The sentence count of posted text and of a reply line SHALL NOT end a sentence at a stop inside `e.g.`, `i.e.`, a title, a dotted initialism or ellipsis before a lower case word, or a dotted name (a chain with two dots, a call, an upper case member). A stop with a closing mark before the space, or of another script, ends one. Both paths use one function.

**Decisions**: D1234

#### Scenario: An abbreviation and a dotted name are one sentence

- **GIVEN** the reply lines `Used e.g. a map instead of a list.` and `Call foo.Bar() later.`
- **WHEN** the reply grammar and the posted-text check count their sentences
- **THEN** each line is one sentence, while `Used the U.S. Then renamed it.` is two
