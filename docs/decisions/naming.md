# Decisions: naming

## Config / install / rename (locked earlier)

- **D006** `history` (superseded by D102, D103) Rename to repos-dev-methodology / rdm / ~/.repos-dev-methodology / RDM_HOME / marketplace rdm; GitHub repo renamed; v2.0.0.

## GitHub provider, batch D

- **D031** `active` E20: init question; default selected = hide (no disclosure). Options: hide / label + Authorship block / + trailer (Assisted-by or tool-native). Never Signed-off-by from agents.

## Agent identity (local://agent-identity.md) — owner answers

- **D058** `history` (superseded by D211) Branch naming: `rdm/<type>/<key>-<slug>` (visibly rdm-made).

## Final name revision 1 (SUPERSEDED by revision 2 "Calmer" below; read every `calm` here as `calmer`)

- **D091** `history` (superseded by D101) Brand: **Calm**. README title "Calm — keeps parallel AI agents from stepping on each other". The brand never names GitHub; the README says GitHub is supported now and other hosts come later.
- **D092** `history` (superseded by D102, D103) CLI `calm`, home `~/.calm`, env `CALM_HOME`, dev worktrees under `~/.calm-dev`, GitHub repo `ctxr-dev/calm`, plugin `calm`, marketplace `calm`, sandbox repo `ctxr-dev/calm-e2e-sandbox`.
- **D093** `history` (superseded by D100) Rejected: rdm (collides with edpaget/rdm, an LLM roadmap CLI with `rdm init`), rwf (hard to read), rely, reflo, steadi, dowel, tenon, cotter, fettle, cox, kerf, lanes, steady, keeper; tidy (macOS ships /usr/bin/tidy).
- **D094** `history` (superseded by D103) npm in v2.0.0: package `@ctxr/calm` (the scope belongs to the owner, maintainer `meshin`), bin `calm`; `calm install|uninstall claude|codex|omp` registers the plugin from the matching GitHub tag. Publish from CI with provenance (the owner adds an npm token secret). The unscoped `calm` placeholder is left alone.

## Final name, revision 2 (supersedes "Calm")

- **D100** `active` Brand **Calmer**, domain `calmer.dev`. It was free in the .dev registry (RDAP 404) on 2026-11-23; the owner registers it, and the price is to be checked at the registrar. `calm.dev` is taken.
- **D101** `active` README title "Calmer — makes parallel AI agent work calmer".
- **D102** `active` CLI `calmer`, home `~/.calmer`, env `CALMER_HOME` / `CALMER_GUARD`, dev worktrees `~/.calmer-dev`.
- **D103** `active` GitHub repo `ctxr-dev/calmer`, plugin and marketplace `calmer`, sandbox `ctxr-dev/calmer-e2e-sandbox`, npm `@ctxr/calmer` (bin `calmer`). The unscoped npm `calmer` was also free on 2026-11-23.
- **D104** `active` Branch prefix `calmer/<type>/<key>-<slug>`; slash commands `/calmer:<cmd>` (Claude), `/calmer-<cmd>` (OMP), skills `calmer-<cmd>` (Codex).
- **D105** `active` Verified on 2026-11-23: `ctxr-dev/calmer` and `ctxr-dev/calmer-e2e-sandbox` return 404 (free). The GitHub user `calmer` exists but is unrelated.

## Flexibility principles (owner answers 2026-11-24) — SUPERSEDE earlier defaults where they conflict

- **D172** `active` Naming conventions are configurable in v2.0.0, even in the default profile:
  - the branch name pattern;
  - the PR title pattern;
  - the PR description template.
  Options: follow my own rules (Calmer does not invent names) / Calmer's pattern / my pattern (a template with tokens and optional parts, e.g. `[prefix/]<ISSUE-KEY>_<title>-in-<repo>`). Research the approaches and the template syntax (NamingConventions).

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D175** `active` Naming option A in v2.0.0: own template / Calmer template / follow my own rules, for the branch name, the PR title and the PR description. One engine (~215 lines). Names: key, type, scope, title, repo, user. Transforms: lower, hash, max<N>. Init and doctor render 4 previews and check `git check-ref-format` plus the 244-byte limit. The lease stores `key` (input, immutable) and `branch` (observed); parse-back is a labelled hint only.
- **D176** `active` Template syntax (owner correction): `<token>` is a REQUIRED value; `[ ... ]` is an OPTIONAL group, dropped when any token inside is empty. The owner's example is `[<type>/]<key>_<title>_-in-<repo>`. Escapes: `\<`, `\>`, `\[`, `\]`, `\\`.

## New init copy review (owner answers 2026-11-24; local://init-copy-v2-additions.md)

- **D211** `active` Branch prefix rule (owner): branch names that start with `calmer/` (or any Calmer-branded prefix) are used ONLY when the user explicitly picks them at init, never silently, because some companies forbid them. Calmer's default branch pattern carries no Calmer prefix, e.g. `[<type>/][<key>-]<title:max40>`. The same applies to any other Calmer-branded name a remote can see (PR titles, labels, commit trailers). Local-only names (`refs/calmer/**` pins, never pushed, and `~/.calmer`) are unaffected.

## Review round 1 (naming-engine and init-harness, 2026-12-05)

- **D753** `active` The card `calmer` stores `{mode: "template", template: <the built-in string of the text>}` and not `{mode: "template"}` alone, because layers merge key by key and a custom template on the organization or global layer would otherwise win over a repository that picked Calmer's pattern. An absent `template` still reads as the built-in string. Stated limit: a later release that changes a built-in string does not reach a repository that already stored it, and that repository reads back as `custom` until the card is picked again. See D172, D175 and D211.
- **D754** `active` `doctor` treats a task key as required when `tracker.kind` is not `none`. Conventional Branch is read from the prefix of the pattern itself (`feature/`, `bugfix/`, `hotfix/`, `release/`, `chore/`), and the flags `--key-required` and `--conventional-branch` of the hidden `calmer naming check` stay explicit overrides. See D175.
- **D755** `active` `doctor` prints the line `not set up here: run calmer init` at level `warn` when the working directory is inside a repository whose repo layer is not `active`. A working directory with no repository, and a repository that is active, get no such line. Stated limit: the line reports only the activation flag of the repo layer; it does not check that every answer of the repo layer is complete.
- **D810** `active` `init` runs the naming check on every naming pattern it writes, and on a stored custom pattern when the merge style, the key pattern or the tracker changes in the same run, with the values in force after the run. It prints the four previews and every warning and problem and never refuses the save; when git cannot be run it says the branch names were not checked against git's rules. The overlap answer "Calmer's pattern" for branch names, pull request titles and descriptions stores the built-in template of its kind, the value `answerFor(kind, "calmer")` returns, so an organization's custom template cannot beat the project's own answer in the layer merge. See D753 and D754.

## Review round 7 (naming-engine)

- **D1343** `active` The review of round 7 for naming-engine (finding R7-CI3-6) refuses the `hash` transform in a branch pattern. `hash` shows a numeric key as `#42`, but a branch name holds only letters, digits, dot, dash and underscore, so the `#` was dropped without a word and the name differed from the preview. D175 and the spec were silent about branches. The parser now throws `hash-on-branch` with the reason "the hash transform cannot be used in a branch pattern, because a branch name cannot hold #; use <key> for the digits", so `calmer naming render`, `calmer naming check`, `init` and `doctor` report it, and no name is changed silently. Rejected: keep the silent drop, and a fourth transform that leaves the `#` out. `hash` in a title or a description is unchanged. No built-in pattern uses `hash`; a stored custom branch pattern that has it fails its check. Cites D175. Row M3393. No RV row.
