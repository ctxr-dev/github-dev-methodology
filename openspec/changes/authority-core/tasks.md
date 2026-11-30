## 1. Tokenizer and unwrapper

- [ ] 1.1 Write the tokenizer: quotes, leading `VAR=` words, message-flag values, short-option clusters, option prefixes from `git-options.json`, the one-simple-command rule and the segment test.
- [ ] 1.2 Write the unwrapper: wrappers to depth 8, process substitutions, heredoc consumers, `gh` and `git` aliases, unknown first words, variable command words, script operands and unreadable words.
- [ ] 1.3 Write `tests/tools/gen/git-options.mjs` and generate `git-options.json`; add the option-prefix mutants.
- [ ] 1.4 Add the tokenizer and unwrapping cases: heredoc consumers, flag-value skips, option-prefix and command-line forms.

## 2. Protected paths

- [ ] 2.1 Write `resolveTargets` and the matcher in `protected.mjs`, and the data `protected-paths.json` and `readers.json`.
- [ ] 2.2 Cover the write half, the any-verb half, the value of a leading `VAR=` word, the interpreter rule, the directory-change rule and the grouped-call rule through the one resolver.
- [ ] 2.3 Write the record of git's config files and the one function that `init`, `doctor` and the session-start hook call to write it.
- [ ] 2.4 Add the protected-path cases and the exemption cases of the real `calmer.mjs` with loader words.

## 3. Decision function and pattern data

- [ ] 3.1 Write `decide.mjs` and `patterns-git.mjs`, with the five lock rows, the scoped conditions and the generic asks as data.
- [ ] 3.2 Write `remote-refs.json` and the test that fails when it and the rows disagree.
- [ ] 3.3 Write `hook-env-allow.json`, `hook-switches.json` and `mcp-write-tools.json`.

## 4. Always-deny and fixed rows

- [ ] 4.1 Implement the always-deny rows, the reason frames and the deny canary.
- [ ] 4.2 Implement the fixed ask rows: policy and home files, client lifecycle, nested clients, launch environment, hook-running variables, worktree removal, remote refs, thread resolve, outside code.

## 5. Leased refs, vanished state and preview gate

- [ ] 5.1 Implement the leased ref-write row and its cases against fixture repositories.
- [ ] 5.2 Implement the vanished-settings rule and the sentinel rules.
- [ ] 5.3 Write `preview-gate.mjs` and the gate cases for each preview kind.

## 6. Send class

- [ ] 6.1 Write the neutral send-form data and the send-class cases for `git commit -m` and `-F`, `git tag -m`, `git push`, the network tools, the publish verbs and MCP.

## 7. Test matrix

- [ ] 7.1 Write `tests/authority/oracle.json` and `tests/authority/expand.mjs`, with the import-rule test.
- [ ] 7.2 Add the hardening cases C87, C88, C90, C91, C95, C96, C98, C99, C102, C103, C143, C144, C149, C155 to C157, C159, C160, C163, C180, C188, C191, C193, C194, C196, C199, C206, C210 to C212, C215, C224, C225, C227 to C230 and C232 to C239.
- [ ] 7.3 Add the mutants M19, M21, M26 to M28, M30, M33, M39, M45, M47, M48, M50, M52, M61 to M63, M68, M75, M76, M81 to M85, M87, M91 to M97, M99 to M108, M110 to M117, M120 to M128, M130, M131, M133 to M136, M138 to M140, M142 to M145, M150, M155 and M160.

## 8. Handoffs

- [ ] 8.1 Write the sink file `assets/sinks/authority-core.json`, the registry file `assets/registry/permissions.json`, the doctor check `doctor-checks/authority-core.mjs` and the release check `validate-release/authority-core.mjs`.
