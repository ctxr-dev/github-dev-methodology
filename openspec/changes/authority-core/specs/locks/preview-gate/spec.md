## Purpose

The preview gate is the hook's check of every `--apply <id>` call. An apply that posts text under the user's name, removes paths and branches or changes an authority value acts on a stored preview. The gate makes sure that the person approves exactly that stored text and nothing that differs from what would run. It denies where a question would be meaningless, and it builds the question itself from the stored file.

## ADDED Requirements

### Requirement: The hook reads the stored preview first and denies without it
For every `--apply <id>` the hook SHALL first read `previews/<id>.json` (a file read, no network) and SHALL deny, never ask, unless the preview exists in the hook's own home (the home that the hook reads its settings from, never one that a word of the call names), has not expired and is bound to this repository, this session and this home. The reason SHALL be "The preview you saw is not the one that would run: make a new one".

**Decisions**: D541, D248

#### Scenario: Each way a preview can be wrong is a deny
- **GIVEN** `calmer pr round 5 --apply <id>` and a preview that is missing, expired, bound to another repository, session or home, or, for a round preview, replaced by a newer round preview of the same pull request
- **WHEN** the hook judges the call
- **THEN** each is denied with the reason of the gate, and no question is asked

#### Scenario: A home named by a word of the call is not read
- **GIVEN** a preview copied into a second home and an apply with `CALMER_HOME` pointing at that home
- **WHEN** the hook judges the call
- **THEN** it reads its own home only, finds no preview and denies

### Requirement: A preview expires after thirty minutes
A preview SHALL expire 30 minutes after it was written, the same for every preview kind (`pr-round`, `contribute-send`, `cleanup` and the authority change). A long cleanup preview that expires SHALL be made again, and an apply of an expired preview SHALL be denied by the gate.

**Decisions**: D583, D248

#### Scenario: An old round preview is denied
- **GIVEN** a set-up repo with `permissions.pr=ask` and a `pr-round` preview older than 30 minutes
- **WHEN** `calmer pr round 5 --apply <id>` is judged
- **THEN** it is denied with the reason of the gate

### Requirement: Only a round preview is replaced by a newer one
Writing a `pr-round` preview SHALL remove every older `pr-round` preview of the same repository and pull request, so that an apply of the older one is denied by the gate and the newer one passes it. A preview of any other kind (`contribute-send`, `cleanup` and the authority change) SHALL NOT be replaced by a newer preview; it stays valid until it expires or is applied.

**Decisions**: D541, D248

#### Scenario: A newer round preview replaces the older one only
- **GIVEN** two round previews of the same pull request, and two cleanup previews of the same repository
- **WHEN** `--apply` of each is judged
- **THEN** the older round preview is denied with the reason of the gate, the newer one passes it, and both cleanup previews pass it

### Requirement: The preview digest covers the home that wrote it
A preview's digest SHALL cover the home that wrote it, so that a preview copied into a second home, or one whose `bound.home` was edited, has another digest and is refused, and a preview that is regenerated in a second home gets another id, which a hook that reads its own home does not hold. The preview id SHALL be the first 16 hex digits of the digest.

**Decisions**: D541, D248

#### Scenario: A copied preview is refused by the apply and by the hook
- **GIVEN** a preview file copied into a second home
- **WHEN** a CLI whose sentinel names that home applies it, and the hook judges the same call
- **THEN** `--apply` refuses it with the text of the gate and the hook denies it

### Requirement: The hook re-checks the stored text before it builds a question
When the gate holds, the hook SHALL re-read the text of the preview file, check it against the digest again and run the masker and the class filter of the reply grammar over everything that it is about to show. A difference, a hit or a refused class SHALL refuse with the reason of the gate, so that the person never approves text that differs from what would be sent.

**Decisions**: D353, D426, D701

#### Scenario: Text that changed or hides something is refused
- **GIVEN** a preview file edited after `--apply` was prepared, one whose text the masker changes, and one with U+202E, ESC, a C1 byte or an unassigned code point in a reply
- **WHEN** the hook builds the question
- **THEN** each is refused, while a reply in another language passes

### Requirement: The question shows the text first and the counts and digest last
The native question for `calmer pr round … --apply <id>` SHALL show every reply of the round in full and then the counts and the digest. The question for `calmer contribute send … --apply <id>` SHALL show the exact title and body, then the counts and the digest, then the diff, every commit message, every changed path and the branch name, so that a cut can never remove the text that the person approves. Only the sanitized preview text is shown, and the reason frame holds nothing of the call.

**Decisions**: D442, D353, D701

#### Scenario: The replies stand before the counts
- **GIVEN** a round preview with several replies
- **WHEN** the hook builds the question
- **THEN** every reply is in the asked text, before the counts and the digest

#### Scenario: A contribution is shown whole or sent to the terminal
- **GIVEN** a contribution preview, one whose diff or commit message holds a hidden character, and one whose whole text is over the limits of the client
- **WHEN** the hook builds the question
- **THEN** the first is asked with the title and body first and then the counts, the digest, the diff, every message, every path and the branch, and the others are denied with the reason of copy item 35 and never cut

### Requirement: A question is never longer than the client's limits
A question SHALL never be longer than the client's `askTextMax` characters or `askLinesMax` lines (the lines at 80 columns by 24 rows, counting one line for each 80 characters of a line of text). A preview that does not fit SHALL be denied on every client with the reason of copy item 35, and no question SHALL be asked. The sanitized text is shown in full up to these limits and is not cut by the 400-character cap of the fixed wording.

**Decisions**: D436, D442, D703

#### Scenario: A round at the limit is asked and one over it is denied
- **GIVEN** a 20-reply round, a stub limit of characters and again a stub limit of lines, and a round of exactly either limit
- **WHEN** the hook judges the apply
- **THEN** the round over a limit is denied with the reason of copy item 35, and the round of exactly the limit is asked

### Requirement: A too-long preview is denied with the command and the stored path
The denial of a long preview and the Codex denial SHALL name the Calmer command of the preview, whose number and id come from the preview file, and the denial of copy item 35 SHALL name the path `previews/<id>.json` of the Calmer home, which exists and holds the text that the question would have shown. The user runs the command in a terminal, where `--apply` refuses under a client binary.

**Decisions**: D436, D462, D691

#### Scenario: The user is told where to read it and what to run
- **GIVEN** a contribution whose diff exceeds `askTextMax`
- **WHEN** the apply is denied
- **THEN** the reason names the stored preview path and `calmer contribute send <id>`, and the terminal preview prints the diff through the `\u` escaper

### Requirement: The terminal path is a convenience for a person
A terminal `--apply` SHALL refuse when a client binary (`claude`, `codex`, `omp`) is a process ancestor. The terminal test SHALL be a convenience for a person and not a barrier, because an agent can fake a terminal (`script`, a pty, `ssh -t`); on Codex the hook's deny of `--apply` is the barrier, and the README calls the test a hurdle.

**Decisions**: D442, D581

#### Scenario: A faked terminal is no barrier by itself
- **GIVEN** an agent that runs `calmer pr round 5 --apply <id>` under `script`
- **WHEN** the hook judges the call
- **THEN** the decision comes from the hook's own rules and not from the terminal test

### Requirement: The ask of an apply lists what it changes
The ask of an apply SHALL list what it changes, built by the hook from the stored file: for a preview that touches `permissions.*` or `active`, each key with its old and new value; for `calmer cleanup --apply <id>`, each path and branch that the preview removes. A preview whose `from` or `to` was edited after it was written SHALL be refused, because the digest covers them.

**Decisions**: D467, D249

#### Scenario: The golden ask shows both keys
- **GIVEN** a preview that raises `permissions.merge` from `ask` to `scoped` and `permissions.push` from `ask` to `allow`
- **WHEN** the hook builds the ask
- **THEN** it shows both keys with their old and new values, and a preview with an edited `to` is refused

### Requirement: The hook reads the preview to decide whether an apply is an authority change
The hook SHALL read the `--apply <id>` preview from `previews/<id>.json` to decide whether the apply is an authority change: a preview that touches `permissions.*`, or `active` as a lowering (`init --decline`, `config set --scope repo active false` in an activated repo, any write that moves a repo from activated to not set up), is one, and activating a repo needs no preview. Codex SHALL deny it with the terminal instruction.

**Decisions**: D249, D451

#### Scenario: Lowering a repo needs a preview and an ask
- **GIVEN** an activated repo
- **WHEN** `calmer init --decline` runs
- **THEN** it writes a preview and no file, and its `--apply` asks (Codex: denies with the terminal instruction)

### Requirement: Each preview kind has gate cases in the matrix
The matrix SHALL test the gate for each preview kind: an apply is denied when the preview is missing, expired, bound to another repository, session or home, and, for a round preview, when a newer round preview of the same pull request replaced it. It SHALL test the golden ask of an authority change, the ask of a `cleanup --apply` that lists each path and branch, the denial of a change too long for `askTextMax` and the stored preview path in the denial of a long preview.

**Decisions**: D579, D436

#### Scenario: The gate cases exist for every kind
- **GIVEN** the preview kinds `pr-round`, `contribute-send`, `cleanup` and the authority change
- **WHEN** the matrix is expanded
- **THEN** each kind has a case for each state of the preview on every client

### Requirement: The apply of a config move asks with the move named
The gate SHALL build the question of a `config-move` preview from its stored names and settings, so that it names the old and the new repository and every setting that the old one loses. A stored move without both names or without a list of settings SHALL be refused with no question. On Codex the terminal instruction SHALL be the `calmer config move <old> <new> --apply <id>` command of that preview.

**Decisions**: D249, D451

#### Scenario: A move apply asks and Codex gets the command
- **GIVEN** a stored `config-move` preview and a `calmer config move <old> <new> --apply <id>` call
- **WHEN** the hook judges the call
- **THEN** Claude and OMP ask the question that names both repositories and the settings, and Codex denies with the terminal instruction that names that command

#### Scenario: A move without its names is refused
- **GIVEN** a stored `config-move` preview that lacks `from`, `to` or `keys`
- **WHEN** the hook judges its apply
- **THEN** it is denied with the gate reason and no question is shown

### Requirement: The apply of an iterations extension asks with the iterations named
The gate SHALL build the question of an `iterations-extend` preview from its stored project, field and added iterations, naming each added iteration with its start date and length, and SHALL refuse with no question a stored extension whose project, field, count, kept number or list of added iterations is not valid. On Codex the terminal instruction SHALL be the `calmer iterations extend` command of that preview.

**Decisions**: D045

#### Scenario: An iterations apply asks and Codex gets the command
- **GIVEN** a stored `iterations-extend` preview and a `calmer iterations extend --count <n> --project <url> --apply <id>` call
- **WHEN** the hook judges the call
- **THEN** Claude and OMP ask the question that names the project, the field and the added iterations, and Codex denies with the terminal instruction that names that command

#### Scenario: An extension without its project or iterations is refused
- **GIVEN** a stored `iterations-extend` preview whose project is not a project address or whose added list is empty
- **WHEN** the hook judges its apply
- **THEN** it is denied with the gate reason and no question is shown

#### Scenario: A field other than the default one is named in the command
- **GIVEN** a stored `iterations-extend` preview for a field called `Sprint`
- **WHEN** the hook judges its apply
- **THEN** the question names the `Sprint` field and the terminal instruction carries `--field 'Sprint'`
