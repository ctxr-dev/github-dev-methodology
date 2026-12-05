## Purpose

The user chooses, for each of the branch name, the PR title and the PR description, whether Calmer's pattern, the user's own pattern or the user's own rules decide. This capability defines the cards, the stored shape, the built-in strings, and the rule that no built-in text carries a Calmer name unless the user picks the explicit prefix card.

## ADDED Requirements

### Requirement: Each text has its own mode and its own cards

The user SHALL see three cards per text: Calmer's pattern, my pattern and follow my own rules. Branches SHALL get a fourth card, Calmer's pattern with a calmer/ prefix. The option ids SHALL be `calmer`, `custom`, `calmer-prefixed` and `own`. The answer SHALL be stored per text as `naming.branch`, `naming.title` and `naming.body` = `{mode, template}`, switchable independently, with two internal modes: `template` and `own`.

**Decisions**: D172, D175, D211

#### Scenario: One text switches alone
- **GIVEN** the three texts in Calmer's pattern
- **WHEN** the user switches only the title to `own`
- **THEN** `naming.title` holds mode `own` and `naming.branch` and `naming.body` are unchanged

### Requirement: An absent template means the built-in string

An absent `template` SHALL mean Calmer's built-in string. For branches it SHALL be `[<type>/][<key>-]<title:max40>`, for PR titles `<type>[(<scope>)]: <title>`, and for descriptions Summary, How it was checked and a Work item line, which is left out without a key.

**Decisions**: D172, D175, D211

#### Scenario: A description without a key has no work item line
- **GIVEN** the built-in description template and no work key
- **WHEN** the description is rendered
- **THEN** it holds Summary and How it was checked and no Work item line

### Requirement: The built-in text follows the comment style

The built-in text SHALL follow the comment-style rule: short, plain words and no capitals for emphasis. The built-in description template SHALL be covered by the posted-text lint, which another slice owns; this slice writes the template and not the lint.

**Decisions**: D227

#### Scenario: The posted-text lint reads the built-in template
- **GIVEN** the built-in description template
- **WHEN** the posted-text lint runs on its rendered text
- **THEN** the lint passes

### Requirement: My pattern and the prefix card store a template

"My pattern" SHALL store the string that the user typed. The prefix card SHALL store `calmer/[<type>/][<key>-]<title:max40>` as the branch template.

**Decisions**: D172, D104, D211

#### Scenario: The prefix card stores the prefixed branch template
- **GIVEN** the user picks the card with the id `calmer-prefixed`
- **WHEN** the answer is stored
- **THEN** `naming.branch` holds mode `template` and the template above

### Requirement: The card Calmer's pattern stores the built-in string

The card `calmer` SHALL store `{mode: "template", template: <the built-in string of the text>}`, so that a custom template on the organization or global layer cannot win over a repository that picked Calmer's pattern. An absent `template` SHALL still read as the built-in string. A later release that changes a built-in string SHALL NOT reach a repository that already stored it; that repository reads back as `custom` until the card is picked again.

**Decisions**: D753, D172, D175

#### Scenario: A repository keeps Calmer's pattern over an organization pattern
- **GIVEN** an organization layer with a custom `naming.branch` template and a repository layer that holds the answer of the card `calmer`
- **WHEN** the layers are resolved
- **THEN** the resolved answer reads back as the option `calmer` and renders the built-in string

### Requirement: Follow my own rules means Calmer enforces no names

The mode `own` SHALL mean that Calmer proposes, checks and enforces no names for that text.

**Decisions**: D172, D171

#### Scenario: Own mode runs no name check
- **GIVEN** `naming.branch` in mode `own` and a branch with any name
- **WHEN** `doctor` runs the naming checks
- **THEN** no check runs on the branch name

### Requirement: The key pattern is one separate key and type words are Calmer's own

`naming.key_pattern` SHALL be one separate key and not part of any text's `{mode, template}`. Type words SHALL be Calmer's own unless the user's pattern writes them; the questions "My project's form" and "Team words" are dropped from the approved copy.

**Decisions**: D175, D207

#### Scenario: The key pattern is stored apart from the texts
- **GIVEN** the user sets `naming.key_pattern`
- **WHEN** the stored naming keys are read
- **THEN** the pattern is its own key and no `naming.branch`, `naming.title` or `naming.body` value changed

### Requirement: No built-in text carries a Calmer name

No built-in pattern, example, label or default text SHALL carry a Calmer name. The prefix `calmer/*` or any Calmer-branded prefix SHALL be used only when the user picks the explicit prefix card at init. The same SHALL hold for every name that a remote can see: PR titles, labels, commit trailers, issue bodies and forms. Local-only names, such as `refs/calmer/*` pins that are never pushed and `~/.calmer`, are unaffected.

**Decisions**: D211

#### Scenario: Built-in previews contain no Calmer name
- **GIVEN** the built-in patterns of the branch, the PR title and the description
- **WHEN** their previews are rendered
- **THEN** none contains `calmer`, case-insensitively

#### Scenario: Only the prefix card starts with the product name
- **GIVEN** every naming fixture
- **WHEN** the branch previews are compared
- **THEN** only the prefix card matches `calmer/*` and its name passes `git check-ref-format`

### Requirement: Own-rules mode creates a detached locked worktree named by the key

`calmer work ABC-123` in own-rules mode SHALL run `git worktree add --detach --lock --reason "calmer key=ABC-123" <path> <base>` in a folder named by the key; with no key the folder SHALL be a short slug plus a 4-character suffix. It SHALL add one line to the session context: "Work key: ABC-123. Name the branch, the PR title and the description with your own rules; Calmer checks none of them." The agent then runs `git switch -c <its own name>`.

**Decisions**: D177, D175

#### Scenario: A keyed folder
- **GIVEN** own-rules mode and the key `ABC-123`
- **WHEN** `calmer work ABC-123` runs
- **THEN** the worktree is detached and locked with the reason `calmer key=ABC-123` in a folder named `ABC-123`, and the session context has the Work key line

#### Scenario: A folder with no key
- **GIVEN** own-rules mode and no key
- **WHEN** `calmer work` runs
- **THEN** the folder name is a short slug plus a 4-character suffix
