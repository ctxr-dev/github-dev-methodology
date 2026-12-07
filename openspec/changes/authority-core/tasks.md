## 1. Tokenizer and unwrapper

- [x] 1.1 Write the tokenizer: quotes, leading `VAR=` words, message-flag values, short-option clusters, option prefixes of any length from `git-options.json`, the one-simple-command rule and the segment test; read the legacy `git config` form with its options after the key and value (skip them) and compare keys in lowercase.
- [x] 1.2 Write the unwrapper: wrappers to depth 8, process substitutions, heredoc consumers, `gh` and `git` aliases, unknown first words, variable command words, script operands and unreadable words.
- [x] 1.3 Write `tests/tools/gen/git-options.mjs` and generate `git-options.json`: read the options with `git <verb> --git-completion-helper-all` (the plain helper omits options), never read the exit code of `-h` (0 on git 2.56.1, 129 on Apple git 2.54.0), and record the git version.
- [x] 1.4 Add the tokenizer and unwrapping cases: heredoc consumers, flag-value skips, option-prefix and command-line forms.
- [x] 1.5 Add the option-prefix mutants, including the one- and two-character prefixes of wave-0 fixture tests/fixtures/live/git/git-options-2.56.1.json.

## 2. Protected paths

- [x] 2.1 Write `resolveTargets` and the matcher in `protected.mjs`, and the data `protected-paths.json` and `readers.json`; move the protected entries with the home variables of each client (OMP `PI_CODING_AGENT_DIR`, `PI_CONFIG_DIR`, a profile folder, `XDG_DATA_HOME`) and protect the folder that a directory marketplace runs its hooks from.
- [x] 2.2 Cover the write half, the any-verb half, the value of a leading `VAR=` word, the interpreter rule, the directory-change rule and the grouped-call rule through the one resolver.
- [x] 2.3 Write the record of git's config files and the one function that `init`, `doctor` and the session-start hook call to write it.
- [x] 2.4 Add the protected-path cases and the exemption cases of the real `calmer.mjs` with loader words.

## 3. Decision function and pattern data

- [x] 3.1 Write `decide.mjs` and `patterns-git.mjs`, with the five lock rows, the scoped conditions and the generic asks as data.
- [x] 3.2 Write `remote-refs.json` and the test that fails when it and the rows disagree.
- [x] 3.3 Write `hook-env-allow.json`, `hook-switches.json` (with the nested-client words of each client) and `mcp-write-tools.json`.
- [x] 3.4 Mark the deny of an ask that the client cannot show, rank a real deny above it and let the verdict say that it was asked, for the hook's secret check (`launcher-clients-fence`); add the mutant M270.

## 4. Always-deny and fixed rows

- [x] 4.1 Implement the always-deny rows, the reason frames and the deny canary; the skip-checks row covers `git am -n`, `-n` inside a cluster and the accepted abbreviations of `--no-verify` per verb (wave-0 fixture tests/fixtures/live/git/git-hook-bypass.json).
- [x] 4.2 Implement the fixed ask rows: policy and home files, client lifecycle, nested clients, launch environment, hook-running variables, worktree removal, remote refs, thread resolve, outside code. (The rows of `rows-ask.mjs` judge shell calls. The path forms of the policy row come from the protected-path matcher of 2.1 and the Edit and Write forms of the remote-refs row from `matchRemoteRefPath`, both through `decide.mjs`; the policy row here holds the `git config edit` forms.)
- [x] 4.3 Read the route of a `gh api` call through one function for every row and for the classifier, so that a full URL, a GitHub Enterprise Server URL, a scheme in capital letters, a fragment, a dot segment, a repeated slash and an escaped letter match the same always-deny and ask rows as the plain route; add the mutant M278.
- [x] 4.4 Read the alias `@` of `HEAD` as `HEAD` in a push refspec, so that `git -C <default branch checkout> push origin @` asks under `permissions.push=scoped` as `git push origin HEAD` does; add the mutant M291.
- [x] 4.5 Read a push refspec with a pattern (`*`) as a destination that cannot be judged, so that `git push origin 'refs/heads/*:refs/heads/*'` asks under `permissions.push=scoped`; add the mutant M292.
- [x] 4.6 Unwrap the command of each `-exec`, `-execdir`, `-ok` and `-okdir` clause of `find`, so that a push, a merge or a review that runs inside `find` is judged like the call itself; add the mutant M293.
- [x] 4.7 Keep the send scan on while the guard is paused: export `decideSecretsOnly`, which judges only the send class with the same unwrapper, send classes and scan as `decide`, adds no lock row, and denies a command that cannot be read (a variable command, a script or a carrier that cannot be resolved); the hook calls it from `launcher-clients-fence`; add the mutant M306.

## 5. Leased refs, vanished state and preview gate

- [x] 5.1 Implement the leased ref-write row (with `git branch -C`, `--copy --force`, `--delete-merged` and `git symbolic-ref`; `git update-ref --stdin` asks) and its cases against fixture repositories.
- [x] 5.2 Implement the vanished-settings rule and the sentinel rules.
- [x] 5.3 Write `preview-gate.mjs` and the gate cases for each preview kind.

## 6. Send class

- [x] 6.1 Write the neutral send-form data and the send-class cases for `git commit -m` and `-F`, `git tag -m`, `git push`, the network tools, the publish verbs and MCP.
- [x] 6.2 Make a curl call that only reads a config file a send segment (Gate 2 secrets review, extra probes): `-K` and `--config` join the payload options of the curl row in `send-forms.json`, in the separate, `--config=`, joined (`-Kfile`) and clustered (`-sSK file`) forms, and the limit that `scp` uploads are not read is dropped because `secrets/outbound` reads the local sources of `scp` and `rsync`. Cases in `tests/authority/send-config-hook.test.mjs`, through the Claude and Codex hooks; the mutant M300.

## 7. Test matrix

- [x] 7.1 Write `tests/authority/oracle.json` and `tests/authority/expand.mjs`, with the import-rule test.
- [x] 7.2 Add the hardening cases C87, C88, C90, C91, C95, C96, C98, C99, C102, C103, C143, C144, C149, C155 to C157, C159, C160, C163, C180, C188, C191, C193, C194, C196, C199, C206, C210 to C212, C215, C224, C225, C227 to C230 and C232 to C239. The launcher runs of C88, C102, C103, C143 and C157 and the hook halves of C228, C236 and C238 are left to `launcher-clients-fence` and `doctor`.
- [x] 7.3 Add the mutants M19, M21, M26 to M28, M30, M33, M39, M45, M47, M48, M50, M52, M61 to M63, M68, M75, M76, M81 to M85, M87, M91 to M97, M99 to M108, M110 to M117, M120 to M128, M130, M131, M133 to M136, M138 to M140, M142 to M145, M150, M155 and M160. The OMP-extension half of M128 is left to `launcher-clients-fence`.
- [x] 7.4 Add the hook half of case C240 (D552), at `decide` level on every client (the launcher run itself belongs to `launcher-clients-fence`): an Edit, a Write, a MultiEdit and a NotebookEdit on Claude, an `apply_patch` on Codex and an `edit` and a `write` on OMP, aimed at `~/.calmer.configured` or `state/switch.json` (by `~`, by full path, by a link, after a `..`), are denied on every client, under every authority value, in a repository that is not set up and when the repo cannot be resolved, by the row `sentinel-file-tool` with its approved deny sentence; `echo x > ~/.calmer.configured` (C239), the same shell writes of the switch file (`echo x >`, `printf x >`, `cp`, `tee`, `sed -i`) and a move, removal or replacement of the `state` folder as a whole stay denied with the reason of copy item 69; a file below the folder keeps its ask; `cat ~/.calmer/state/switch.json` and `calmer config guard on` pass; mutant M160 fails the suite (`tests/authority/decide-sentinel-writes.test.mjs` and `decide-sentinel-mutants.test.mjs`).
- [x] 7.5 Pointer to the rest of C240, owned by other changes (`core-seams` 4.6 item 6, ticked): the hook's read of `state/switch.json` is `launcher-clients-fence` 1.4, ticked; the sentinel write is at `core/init/home.mjs:39-41` (`init-harness` 4.2, ticked), the switch writer is `writeSwitch` in `core/switch.mjs`, used by the config guard (`config-registry` 2.6, ticked) and the secrets controls; `calmer doctor` and a hook write neither. Mutant M160 runs in `tests/authority/decide-sentinel-mutants.test.mjs:32` and `tests/authority/file-tool-mutants.test.mjs:94`. This change owns only the deny of an agent write of the sentinel and the switch file (task 7.4). Done: the pointer targets are ticked and those two test files pass.

## 8. Handoffs

- [x] 8.1 Write the sink file `assets/sinks/authority-core.json`, the registry file `assets/registry/permissions.json`, the doctor check `doctor-checks/authority-core.mjs` and the release check `validate-release/authority-core.mjs`.
