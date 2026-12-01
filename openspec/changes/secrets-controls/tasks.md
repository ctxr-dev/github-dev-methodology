## 1. Refresh tool and data (wave 2, needs `secrets-core`)

- [x] 1.1 Write `tests/tools/secrets/{refresh,convert,licence,sweep}.mjs` and the script `npm run secrets:refresh` (`"secrets:refresh": "node tests/tools/secrets/refresh.mjs"`, added in PR #46).
- [x] 1.2 Test the converter's syntax cases, and a refresh that refuses AGPL, CC-BY-SA, Semgrep and unknown licences, a slow pattern, a failed round trip and a set over 600 KB (C141).
- [ ] 1.3 Generate the shards, `manifest.json`, `notices` and `copy.json`; test that a manifest whose hash differs fails and that the generated shards match every example of v0. Open: the generator and its offline tests exist, but the real shards, `manifest.json` and `notices` need the network and ten pinned source commits (none exist here); the per-source readers for the ten upstream layouts also need them.
- [x] 1.4 Write `status.mjs` and the contract row check for `secrets.pattern-data`, the doctor check file and the `validate release` age check.

## 2. Allowlist, records and the secrets command

- [x] 2.1 Write `allow.mjs` and `commands/secrets.mjs` (`allow`, `scan <id>`, `off`): salted HMAC, mode 0600, a terminal and the typed YES, the refusal under a client ancestor, 30 and 365 days, salt and mac copied, inert without the key.
- [x] 2.2 Write the lazy key (temporary file and `link()`, a second creator that gets EEXIST reads the finished file) and the block record.
- [x] 2.3 Write `scanrecord.mjs` (push record, id, HMAC, epoch, 30-day delete) and the remote identity file; write `refname.mjs`.
- [x] 2.4 Write `assets/sinks/secrets-controls.json` with the push record and block record as `machine` kinds.
- [x] 2.5 Write the Secrets line check of `doctor` and test that `core/secrets` reads no switch.
- [x] 2.6 Apply the allowlist of the home in the push scan and in `calmer secrets scan <id>`: `checkPush` and `scanById` call `loadAllowlist` when no `allow` is given, and an allowlist that cannot be read allows nothing (`core/secrets/pushscan.mjs`, `commands/secrets.mjs`). Cases in `tests/secrets/controls/push-allow.test.mjs`.

## 3. Outbound decision and push scan

- [x] 3.1 Write `outbound.mjs`: the decision table, the carrier rules, unresolved carriers, the text flags and the file operands of release and gist commands, the one seam for a second check and the deny for an unreadable `gh api graphql` query.
- [ ] 3.2 Write `pushrange.mjs` (range, superset, `--mirror`, `pushInsteadOf`, `GIT_NO_REPLACE_OBJECTS` and `GIT_NO_LAZY_FETCH` on every git call, submodule modes) and `pushscan.mjs` (fixed diff command, `-c` reader, 10 MB cap with the streamed read, binary merge parts, unreadable push, shallow boundary, a blob that is not local denied as too large, optional external engines). Open for the optional external engines only: `runEngine` is an injected port and no engine runs, because `core/exec` allows only git, gh and ps (a wider allowlist is a security decision for Main).
- [x] 3.3 Test the epoch (a file edited in a copy, one in a subfolder, a dataset shard; a copy in another folder gives the same one), the exact-layer HMAC from file inputs, and the hook that allows only a cleared record for the same epoch.
- [x] 3.4 Test cases C75, C76, C79 to C83 and C85 with the hook faked, and the hardening cases C93, C104, C107, C108, C110, C112, C114 to C117, C147, C154, C162, C164, C165, C167, C168 and C223. Done: tests in `tests/secrets/controls/{result-shapes,push-shapes,push-merge,push-limits,push-readonly,push-unreadable,push-submodule,outbound-routes,outbound-roots}.test.mjs` cover C75, C76, C79, C81, C82, C85, C93, C104, C107, C110, C112, C114 to C117, C147, C164, C165, C167, C168 and C223; `tests/secrets/{refname,scanrecord,pushscan}.test.mjs` cover C80, C83, C108 and C162; C154 is covered in `tests/naming` and `tests/worktrees`; mutants M17 (2 rows), M18, M34 (2 rows), M77 and M86 in `tests/mutation/table/secrets-controls.mjs`. The `carrierOutside` text is a draft with no approved wording yet.
- [x] 3.5 Scan the message of every commit of the range in the push scan and in `calmer secrets scan <id>` as one part named `commit message` (`git cat-file commit`, the same reader, cap, rules, masking and allowlist as a file), read while the diff of the same commit streams so that the second process does not add its start-up time to the 40 s deadline. Cases in `tests/secrets/controls/push-message.test.mjs`.

## 4. Result masking

- [x] 4.1 Write `toolresult.mjs`: node on every result, chunks under the time budget, the cut notice, the walker with its key rule and the record of unknown shapes.
- [x] 4.2 Test a token across a cut point, RSA-4096 and RSA-8192 across a chunk boundary, a cut inside a 10 KB PEM, a 10 MB result as Claude delivers an MCP result (answer within twice the deadline, input read to its end), a deadline that counts reading and parsing, a result with an image part, a failed call on OMP (content, `details` and `isError` masked) and the stated limits for Codex and for Claude failed calls.
- [x] 4.3 Test that the masker's ten copy texts equal the approved fixture.

## 5. Mutants and hand-off

- [x] 5.1 Confirm that the mutants M2, M6, M7, M8, M13, M15, M17, M18, M22, M32, M34, M43, M77 and M86 fail the suite. Done: `tests/mutation/table/secrets-controls.mjs` holds 31 rows for the 14 mutants, and `node tests/mutation/run.mjs --only M2,M6,M7,M8,M13,M15,M17,M18,M22,M32,M34,M43,M77,M86` kills every row; new killer tests `tests/secrets/controls/dataset-redos.test.mjs` (M6), `push-merge.test.mjs` (M18), `push-unreadable.test.mjs` (M17), `push-epoch.test.mjs` (M15), `push-remote-status.test.mjs` (M32), `result-key.test.mjs` (M43) and a `event=@` assertion in `tests/secrets/outbound.test.mjs` (M86). The M18 test exposed a real defect: git prints `Binary files differ` without file names for a combined (merge) diff, so the reader in `pushscan.mjs` did not notice it; the pattern now accepts both forms.
- [x] 5.2 Hand the push-scan functions to `launcher-clients-fence` (which only calls them) and the Secrets line to `doctor`. Done: `clients/secrets/push.mjs` (`judgePush`) calls `checkPush` and is covered by `tests/launcher/secret-hooks.test.mjs`, `scanById` is called by `commands/secrets.mjs`, and the Secrets line is auto-discovered from `core/doctor-checks/secrets-controls.mjs` (`tests/secrets/controls/doctor.test.mjs`).
