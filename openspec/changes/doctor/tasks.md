## 1. Command and checks

- [x] 1.1 Write the `doctor` command with the one-line-per-area output, `--all` and `--json`, and the checks file for this slice.
- [x] 1.2 Hooks line: launcher missing, not executable or failing `sh -n`; the likely causes of a failed node stage; the PreToolUse and result-hook stamp comparison on seeded stamps; the last failure within 48 hours and the hung-node limit.
- [x] 1.3 Clients line: floors, `testedUpTo`, `denyForm` `none`, the failed-call and masking lines, the Codex lines, the Codex rules path comparison, the best-effort label, the red-canary advice that names the silent skip and the stated limits (OMP `eval` cell and later extension, hook-off switch in a file, quiet-machine timing, unmasked copy of a large result).
- [x] 1.4 Records: node, git, gh and ps against the PATH, the first-record `ps` yellow and red lines, the account-database red line.
- [x] 1.5 Sentinel check, vanished-state information, switch and authority lines, launch-environment lines, the Secrets line, the Token line.
- [ ] 1.6 Plugin files line against `integrity.json` and the OMP pin proof; the deny-proof lines; the drift and PATH lines; the "not covered while the hook is broken" lines. Done: the Plugin files line and the pin proof from the files, the deny-proof lines, the dropped PATH entries, the other `PostToolUse` hooks, the no-barrier line, the uncovered rows. Open: the Codex tool-list drift line, the "results of an unknown shape" line, the OMP "tracking a branch" line and the installed-sha comparison need `assets/contracts/clients.json` and a recorded sha, owned by launcher-clients-fence.
- [x] 1.7 Print the snippet for client write access outside the working folder and edit no client file.
- [x] 1.8 Parse `--accept-rules` next to `--all` and hand it to every check as `ports.acceptRules` from the command line only. Done: `parseDoctorArgs` and the usage line in `core/doctor/run.mjs`, the `acceptRules` port in `core/doctor/ports.mjs` (`tests/doctor/accept-rules.test.mjs`, `tests/doctor/end-to-end.test.mjs`); the change-host check reads it to store the new fingerprint of the rules (`change-host` task 3.4).

## 2. Hardening cases and mutants

- [x] 2.1 Hardening cases C105, C134, C146, C185 and C221, each asserted inside the case of the slice that owns the rule. Done: C105 `tests/doctor/hardening.test.mjs:74`, C146 `:109`, C221 `tests/doctor/no-barrier.test.mjs:38,45`; C185 and C134 are held by the docs tag guard `tagProblems` (`tests/docs/checks.test.mjs:37`, the README must show the install lines of `clients.json`) and `tests/release/docs-pin.test.mjs` (a README tag other than the release tag fails). The recorded wave-0 result is read from `tests/fixtures/live/token/ruleset-undo.json`, which needs live GitHub and belongs to the live step of `test-harness` 4.3.
- [x] 2.2 Mutants M54, M74, M89, M132 and M137.
