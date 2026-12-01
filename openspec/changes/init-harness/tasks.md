## 1. Init flow and copy

- [ ] 1.1 Write the failing tests for the layered flow: default layer, empty selection, first-option rule, inherit again, `--answers` rejecting display text.
- [ ] 1.2 Implement the init module, the init command (`--menu`, `--categories --questions`, `--answers`, `--decline`) and the pure paging function.
- [ ] 1.3 Test and implement the live categories per built-in profile (5 on `branches-only`, 7 on `pr-only` and the GitHub layouts) and page 1 for every profile and option limit.
- [ ] 1.4 Write the registry copy files and the sink file; make the copy equal the approved copy file and add the copy-lint test.
- [ ] 1.5 Test that Q5.7 and Q5.8 are inert on `branches-only` and that the conditional questions follow the spec.

## 2. Cards

- [x] 2.1 Test that each card writes exactly its five keys and the first option none; that `postureOf` names a card only for the three exact sets; that an import-rule test fails when the authority module imports it.
- [ ] 2.2 Implement the preview and `--apply` path for a card and for `init --decline` in an activated repository (a preview and no file).
- [ ] 2.3 Test and implement the five lock answers on the SessionStart line and in `doctor` (capitals for anything but `ask` and `never`).

## 3. Harness scan

- [x] 3.1 Implement the path-allowlist scan with scan fixtures (no credentials read, no recursion through a client home).
- [x] 3.2 Write the overlap-topics data (twelve line patterns, five yielding topics) and the overlap question inside a selected category; `doctor` line for the rest.

## 4. Session context and machine records

- [x] 4.1 Implement the session context at most 8,000 characters with the banner lines (switch with end time, hook switches, deny-list variables, client home, client newer than tested, `sessionContext` filtered values); a default install has no switch line and an unset repository has no context.
- [ ] 4.2 Implement the sentinel and home choice from a terminal (`CALMER_HOME` rules, y/N, refusal, `configured 2` migration) with case C94 and its mutant.
- [ ] 4.3 Implement the `ps` record from a terminal and the red and install lines for a machine with no `ps`.
- [x] 4.4 Implement the closing token recommendation line.

## 5. Codex rules

- [x] 5.1 Implement the rules writer and the asset: after the yes only, re-render on a global `permissions.*` change, path without the version folder.
- [x] 5.2 Add the render test for every answer set (no entry, global merge or auto-merge, global push or pr `scoped` or `ask`, global `never`, project `never`).
- [x] 5.3 Add the `doctor` and banner lines for the rules path and for the best-effort label, and the init validate-release and doctor checks of this slice.
