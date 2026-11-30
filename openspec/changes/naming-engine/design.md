## Context

Plan section 5. Owner answers of 2026-11-24 made naming configurable in v2.0.0 even in the default profile, with one engine for three texts, and made the Calmer-branded prefix opt-in only.

## Design

- **Modules.** The engine is about 215 lines in five modules under `core/naming`: `template` (parse the pattern), `tokens` (names and transforms), `render`, `parse` (the key finder) and `check` (the previews and warnings). A hidden command `naming` runs it from the CLI.
- **Syntax.** `<name[:transform]>` is a required value. `[ ... ]` is an optional group dropped when any token inside has no value. Escapes: `\<`, `\>`, `\[`, `\]`, `\\`. Example: `[<type>/]<key>_<title>_-in-<repo>`.
- **Names and transforms.** Names are `key`, `type`, `scope`, `title`, `repo`, `user`, with no aliases because the decisions have none. Transforms are `lower`, `hash` (numeric key shown `#42`) and `max<N>` (cut at a word end). A token with no value outside a group is an error (`needs a value for: type`). Unknown names are errors outside the description. Two free-text tokens may not touch.
- **Cuts and caps.** Branch values are cut to `[A-Za-z0-9._-]`; the branch title is ASCII lowercase words joined by `-`, default `max60`; the PR title and the body keep their text; the whole branch name is capped at 244 bytes.
- **Modes.** Three cards per text; branches get a fourth. Option ids: `calmer`, `custom`, `calmer-prefixed`, `own`. Stored per text as `{mode, template}` under `naming.branch`, `naming.title` and `naming.body`; internal modes `template` and `own`. An absent template means the built-in string. `naming.key_pattern` is one separate key.
- **Built-in strings.** Branch `[<type>/][<key>-]<title:max40>`; PR title `<type>[(<scope>)]: <title>`; description with Summary, How it was checked and a Work item line (left out without a key). They follow the comment-style rule of section 8 and are read by the posted-text lint that another slice adds.
- **No Calmer name by default.** No built-in pattern, example, label or default text carries a Calmer name; `calmer/` is used only when the user picks the prefix card. Local-only names (`refs/calmer/*`, `~/.calmer`) are unaffected.
- **Checks.** `init` and `doctor` render four previews (all values, no key, no type, very long title), run `git check-ref-format --branch` and the 244-byte limit on each branch preview, parse each back, and warn on the cases listed in the spec.
- **Key.** Parse-back is only the `naming.key_pattern` finder. Two different keys in one name are ambiguous, so Calmer asks. A parsed key is a hint and never identity. A rendered branch that exists for another key gets `-2`.
- **Own-rules mode.** `calmer work ABC-123` runs `git worktree add --detach --lock --reason "calmer key=ABC-123" <path> <base>` in a folder named by the key (no key: short slug plus a 4-character suffix) and adds the Work key line to the session context.

## Tests

The built-in previews of all three texts contain no `calmer` (case-insensitive) and the prefix card is the only fixture whose branch preview starts with `calmer/`; grammar and escapes; every error message; the four-preview matrix per mode; `git check-ref-format` on hostile titles; the 244-byte cap with multi-byte text; the key-finder cases (one key, two keys, none); own-mode branch rename recorded; collision suffix; worktree folder names.
