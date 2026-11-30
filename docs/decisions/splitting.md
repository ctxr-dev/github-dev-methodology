# Decisions: splitting

## GitHub provider, batch C

- **D021** `active` E12: init question (strict 200/400 lines + 10/20 files, advisory, or no limit).

## PR splitting (local://pr-splitting-report.md) + part 4 — owner answers

- **D151** `active` Splitting: A + B.
  - A: a ~120-line reference doc in the main skill, read only when the size warning points to it. It comes with a size check on the working diff before the PR exists (names the largest files), one question in category "Pull requests" ("Should Calmer guide your agent on how to split a big change?" yes [default] / no, I have my own way), a read-only `doctor` listing of the user's own size rules, and at most 2 SessionStart lines.
  - B: an explicit-only command `/calmer:split` (Claude), `/calmer-split` (OMP) and skill `calmer-split` (Codex), never auto-invoked (`disable-model-invocation` / `allow_implicit_invocation: false`). It prints a slice plan from the task's scenarios.
  - Precedence, stated as the doc's first lines: the user's request > repo rules and the user's skills (AGENTS.md, CONTRIBUTING.md, PR template) > the Calmer size setting > the Calmer default method. Wording uses "default" and "if you have no rule of your own", never MUST/NEVER.
