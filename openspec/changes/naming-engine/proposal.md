## Why

Users and teams already have rules for branch names, PR titles and PR descriptions, and some companies forbid tool-branded names. Calmer must therefore not invent names silently. It needs one small engine that renders a pattern with tokens and optional parts, three modes per text (Calmer's pattern, the user's pattern, the user's own rules), and checks that `init` and `doctor` can run on the result.

## What changes

- One engine (about 215 lines) renders the branch name, the PR title and the PR description: required tokens, optional groups, escapes, six names, three transforms, cuts and a 244-byte branch cap.
- Each text has its own mode (`naming.branch`, `naming.title`, `naming.body`) and its own cards at init; branches get a fourth, explicit prefix card.
- The built-in strings carry no Calmer name; the prefix `calmer/` appears only when the user picks the prefix card.
- `init` and `doctor` render four previews per text, run `git check-ref-format --branch` and the byte limit, parse each name back, and warn about risky patterns.
- Own-rules mode creates a detached, locked worktree named by the key and tells the agent to name its own branch.

## Capabilities

### New capabilities

- `naming/engine`: syntax, names, transforms, cuts, caps, collision suffix, the key finder and the checks.
- `naming/modes`: the cards, the stored shape, the built-in strings, the no-Calmer-name rule and own-rules mode.

### Modified capabilities

None.

## Impact

- Wave 2. Needs `rename-skeleton`, `core-seams` and `secrets-core`.
- Files: the naming core modules, the hidden naming command, the naming registry rows, the doctor check and the release check. The engine writes no file, so the slice has no sink file.
- The posted-text lint that reads the built-in description template belongs to another slice (wave 3a); this change writes the template only.
- The lease that stores the key and the observed branch belongs to `worktrees-leases`.
