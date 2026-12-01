## 1. Tokenizer and unwrapper

- [x] 1.1 Write the tokenizer: quotes, leading `VAR=` words, message-flag values, short-option clusters, option prefixes of any length from `git-options.json`, the one-simple-command rule and the segment test; read the legacy `git config` form with its options after the key and value (skip them) and compare keys in lowercase.
- [x] 1.2 Write the unwrapper: wrappers to depth 8, process substitutions, heredoc consumers, `gh` and `git` aliases, unknown first words, variable command words, script operands and unreadable words.
- [x] 1.3 Write `tests/tools/gen/git-options.mjs` and generate `git-options.json`: read the options with `git <verb> --git-completion-helper-all` (the plain helper omits options), never read the exit code of `-h` (0 on git 2.56.1, 129 on Apple git 2.54.0), and record the git version.
- [x] 1.4 Add the tokenizer and unwrapping cases: heredoc consumers, flag-value skips, option-prefix and command-line forms.
- [x] 1.5 Add the option-prefix mutants, including the one- and two-character prefixes of wave-0 fixture tests/fixtures/live/git/git-options-2.56.1.json.

## 2. Protected paths

- [ ] 2.1 Write `resolveTargets` and the matcher in `protected.mjs`, and the data `protected-paths.json` and `readers.json`; move the protected entries with the home variables of each client (OMP `PI_CODING_AGENT_DIR`, `PI_CONFIG_DIR`, a profile folder, `XDG_DATA_HOME`) and protect the folder that a directory marketplace runs its hooks from. (open: the data `protected-paths.json` and `readers.json` are written and tested in `assets/guard`, with the client home variables and the directory-marketplace folder; the matcher is written and tested in `protected-set.mjs`, `protected-roots.mjs`, `path-glob.mjs` and `resolve-path.mjs`; `resolveTargets`, the facts loader and `protectedVerdict` are not written.)
- [ ] 2.2 Cover the write half, the any-verb half, the value of a leading `VAR=` word, the interpreter rule, the directory-change rule and the grouped-call rule through the one resolver.
- [x] 2.3 Write the record of git's config files and the one function that `init`, `doctor` and the session-start hook call to write it.
- [ ] 2.4 Add the protected-path cases and the exemption cases of the real `calmer.mjs` with loader words.

## 3. Decision function and pattern data

- [x] 3.1 Write `decide.mjs` and `patterns-git.mjs`, with the five lock rows, the scoped conditions and the generic asks as data.
- [x] 3.2 Write `remote-refs.json` and the test that fails when it and the rows disagree.
- [x] 3.3 Write `hook-env-allow.json`, `hook-switches.json` (with the nested-client words of each client) and `mcp-write-tools.json`.

## 4. Always-deny and fixed rows

- [x] 4.1 Implement the always-deny rows, the reason frames and the deny canary; the skip-checks row covers `git am -n`, `-n` inside a cluster and the accepted abbreviations of `--no-verify` per verb (wave-0 fixture tests/fixtures/live/git/git-hook-bypass.json).
- [x] 4.2 Implement the fixed ask rows: policy and home files, client lifecycle, nested clients, launch environment, hook-running variables, worktree removal, remote refs, thread resolve, outside code. (The rows of `rows-ask.mjs` judge shell calls. The path forms of the policy row come from the protected-path matcher of 2.1 and the Edit and Write forms of the remote-refs row from `matchRemoteRefPath`, both through `decide.mjs`; the policy row here holds the `git config edit` forms.)

## 5. Leased refs, vanished state and preview gate

- [x] 5.1 Implement the leased ref-write row (with `git branch -C`, `--copy --force`, `--delete-merged` and `git symbolic-ref`; `git update-ref --stdin` asks) and its cases against fixture repositories.
- [x] 5.2 Implement the vanished-settings rule and the sentinel rules.
- [x] 5.3 Write `preview-gate.mjs` and the gate cases for each preview kind.

## 6. Send class

- [x] 6.1 Write the neutral send-form data and the send-class cases for `git commit -m` and `-F`, `git tag -m`, `git push`, the network tools, the publish verbs and MCP.

## 7. Test matrix

- [ ] 7.1 Write `tests/authority/oracle.json` and `tests/authority/expand.mjs`, with the import-rule test.
- [ ] 7.2 Add the hardening cases C87, C88, C90, C91, C95, C96, C98, C99, C102, C103, C143, C144, C149, C155 to C157, C159, C160, C163, C180, C188, C191, C193, C194, C196, C199, C206, C210 to C212, C215, C224, C225, C227 to C230 and C232 to C239.
- [ ] 7.3 Add the mutants M19, M21, M26 to M28, M30, M33, M39, M45, M47, M48, M50, M52, M61 to M63, M68, M75, M76, M81 to M85, M87, M91 to M97, M99 to M108, M110 to M117, M120 to M128, M130, M131, M133 to M136, M138 to M140, M142 to M145, M150, M155 and M160.
- [ ] 7.4 Add the hook half of case C240 (D552): an Edit, a Write, a MultiEdit and a NotebookEdit of `~/.calmer.configured` on Claude, an `apply_patch` on Codex and an `edit` and a `write` on OMP are denied on every client, under every authority value, in a repository that is not set up and when the repo cannot be resolved, with the reason of copy item 69, and `echo x > ~/.calmer.configured` stays denied (C239); the same writes of `state/switch.json` are denied, while `cat ~/.calmer/state/switch.json` and `calmer config guard on` pass; mutant M160 fails the suite. Progress: `rows-file-tools.mjs` (row `sentinel-file-tool`, one row for the sentinel and the switch file) and the M160 mutants are written and tested; open: the `decide` wiring with the reason of copy item 69 and the C239 shell redirect leg.
- [ ] 7.5 Open, owned by other changes (the rest of C240, see `core-seams` 4.6 items 4 to 6): `calmer config guard off|on` is in `commands/config.mjs`, which `config-registry` owns, but no task of that change lists the `guard` subcommand (nearest `config-registry` 2.1); `calmer secrets off` is `secrets-controls` 2.1; the hook's read of `state/switch.json` is `launcher-clients-fence` 1.4; this change owns only the deny of an agent write of the sentinel and the switch file (task 7.4).

## 8. Handoffs

- [x] 8.1 Write the sink file `assets/sinks/authority-core.json`, the registry file `assets/registry/permissions.json`, the doctor check `doctor-checks/authority-core.mjs` and the release check `validate-release/authority-core.mjs`.
