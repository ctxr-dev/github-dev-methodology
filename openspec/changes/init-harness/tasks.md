## 1. Init flow and copy

- [x] 1.1 Write the failing tests for the layered flow: default layer, empty selection, first-option rule, inherit again, `--answers` rejecting display text.
- [x] 1.2 Implement the init module, the init command (`--menu`, `--categories --questions`, `--answers`, `--decline`) and the pure paging function.
- [x] 1.3 Test and implement the live categories per built-in profile (5 on `branches-only`, 6 on `pr-only`, 7 on the GitHub layouts once every category has registry rows; the registry at the wave-2 base lists 3) and page 1 for every profile and option limit.
- [x] 1.4 Write the registry copy files and the sink file; make the copy equal the approved copy file and add the copy-lint test.
- [x] 1.5 Test that Q5.7 and Q5.8 are inert on `branches-only` and that the conditional questions follow the spec.

## 2. Cards

- [x] 2.1 Test that each card writes exactly its five keys and the first option none; that `postureOf` names a card only for the three exact sets; that an import-rule test fails when the authority module imports it.
- [x] 2.2 Implement the preview and `--apply` path for a card and for `init --decline` in an activated repository (a preview and no file).
- [x] 2.3 Test and implement the five lock answers on the SessionStart line and in `doctor` (capitals for anything but `ask` and `never`).

## 3. Harness scan

- [x] 3.1 Implement the path-allowlist scan with scan fixtures (no credentials read, no recursion through a client home).
- [x] 3.2 Write the overlap-topics data (twelve line patterns, five yielding topics) and the overlap question inside a selected category; `doctor` line for the rest.

## 4. Session context and machine records

- [x] 4.1 Implement the session context at most 8,000 characters with the banner lines (switch with end time, hook switches, deny-list variables, client home, client newer than tested, `sessionContext` filtered values); a default install has no switch line and an unset repository has no context.
- [x] 4.2 Implement the sentinel and home choice from a terminal (`CALMER_HOME` rules, y/N, refusal, `configured 2` migration) with case C94 and its mutant.
- [x] 4.3 Implement the `ps` record from a terminal and the red and install lines for a machine with no `ps`.
- [x] 4.4 Implement the closing token recommendation line.

## 5. Codex rules

- [x] 5.1 Implement the rules writer and the asset: after the yes only, re-render on a global `permissions.*` change (the `config set` call is task 6.4), path without the version folder.
- [x] 5.2 Add the render test for every answer set (no entry, global merge or auto-merge, global push or pr `scoped` or `ask`, global `never`, project `never`).
- [x] 5.3 Add the `doctor` and banner lines for the rules path and for the best-effort label, and the init validate-release and doctor checks of this slice.

## 6. Init wiring

- [x] 6.1 Write the failing dispatcher and flow tests, then wire the harness scan into `--categories --questions` and `--answers`: `overlap.<topic>` questions inside the selected category, `yours` and `calmer` answers written through `overlapWrites`, and the same-key gate on the regular question.
- [x] 6.2 Wire Q5.6 to `planCodexRules` and `writeCodexRules`: a preview with the path, the file written by `--apply` after the settings, nothing for `leave` and nothing without a Codex folder.
- [x] 6.3 Print `closingLine` as the last line of a saved or applied run.
- [x] 6.4 Wire `refreshCodexRules` into `config set` for a global `permissions.*` entry (`fix/config-registry`, after this change is merged); done in PR #54.

## 7. Bindings to registry rows

- [x] 7.1 Write the failing tests, then bind Q1.3, Q2.1, Q2.2 and Q2.3 to `plan.milestone`, `acceptance.form`, `readiness.mode` and `issue_forms.generate`, and Q3.7 to `splitting.guide` with the values `{ yes: on, no: off }`; test that a structure key and the `copy` link of a row never name different rows.
- [x] 7.2 Write the failing tests, then build the `review.reviewers` map from the answers of Q4.2 to Q4.6.1: `builds` parts in the structure, one module that assembles the records, the check of every entry and `null` for the inherited names that the answer drops; bind Q4.8 to `review.draft_first`.
- [x] 7.3 Read the node id of each added reviewer with one `gh api` call once the answers pass, store it with `who`, and print the `noIdLine` text for a name without an id.
- [x] 7.4 Write the failing tests, then bind Q4.1 to `review.enabled`, Q4.10 to `wip.review_queue` (the option `number` takes a typed whole number), Q4.7 to the `bot` entry of `review.mode` and Q5.5 to `permissions.write_fence`; apply the gate of Q4.1 again (the rule for a question with no row is gone) and test that every condition names a question that has a row; list the Q5 category from the rows named `permissions`. The rows `review.enabled` and `wip.review_queue` come from `reviewers-watch` (PR #77), so this change needs that PR merged first. Q1.2 binds `plan.epic_marker` (work-items) and Q4.9 binds `review.per_person_cap` (reviewers-watch); those two rows come from PR #80 and PR #81, so they merge first. No question asks `review.settle_seconds`.

## 8. Review round 1

- [x] 8.1 Write the failing tests, then read the merge methods and the issue types of the repository once, only for a repository layer whose profile has the `change-host` or `work-items` capability, and set the facts `merge-methods` and `epic-type-missing` from them so that Q3.2 and Q1.2 are asked; a fact that the caller passes wins and needs no read; when the read fails, leave both questions out and print one line that names the questions and the error; the global layer, a profile without the capability and a repository without a provider read nothing (`tests/init/host-facts.test.mjs`).
- [x] 8.2 Name the hardening cases of this slice in the tests that check them: C120 (flagged registry rows in the SessionStart banner, `session-context.test.mjs`), C138 (the Codex rules path in the banner and the rules file), C209 (the agent-token recommendation line, `token-line.test.mjs`) and C231 (launch variables in the banner, `session-context.test.mjs`; the doctor half is in `tests/doctor/sentinel-env.test.mjs`).

## 9. Review round 3

- [x] 9.1 Decide what the legacy `worktrees/` folder holds (R3-WT-8, D1047): `core/init/legacy-work.mjs` calls a folder work when a file or link that is not operating system junk lies in it at any depth, or when it or a folder in it cannot be listed; empty folders and the junk names are not work, so the question is asked after `git worktree remove` left empty parents or the Finder wrote a `.DS_Store`. Done: `tests/init/worktrees-root.test.mjs` (empty folders, twelve junk paths, five work paths, a link, an unreadable path and an unlistable folder, and a terminal run that prints no "already live there" line); mutants M1605 to M1610 killed 7 of 7.
