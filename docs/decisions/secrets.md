# Decisions: secrets

## Secret masking everywhere (owner 2026-11-27) — MUST-HAVE security; OVERRIDES the zero-npm-dependency rule for this purpose only

- **D300** `active` Calmer masks credentials, tokens, keys, passwords and other secrets ALWAYS, in EVERY job it does, not only in contribute. That covers:
  - posted texts, previews, drift reports, contribute bundles, the context pack, handoff notes, evidence records, snapshots;
  - status/doctor output, logs and errors;
  - anything that may leave the machine or be shown.
- **D301** `history` (superseded by D304) Use ALL available secret-detection pattern libraries that constantly collect such patterns; the owner accepts dependencies here ("we can't risk").
- **D302** `active` The only bypass is an explicit YES from the user for a specific value (for example a default dev credential in a dev config). It is never implicit and never by the agent alone.
- **D303** `history` (superseded by D304) Research the best options (SecretMasking): libraries, pattern sources, update path, coverage, and how the YES-allowlist is stored without storing the secret.

## Secret masking design (owner answers 2026-11-27; report: local://secret-masking.md) — resolves "Research pending (SecretMasking)"

- **D304** `active` Option 1: the vendored, licence-gated pattern dataset from ALL ten licence-compatible sources, as DATA, with an own engine. No npm dependency is needed, so the zero-dependency rule holds after all.
  - The sources are Betterleaks, gitleaks, Kingfisher, Titus, Nosey Parker, Trivy, secretlint, Veles, CredSweeper and Microsoft security-utilities.
  - The engine uses Aho-Corasick prefilter windows, the BLOCK and MASK tiers, and 11 core rules.
  - Never bundle TruffleHog (AGPL), secrets-patterns-db (CC-BY-SA), Semgrep rules, GitGuardian or GitHub partner patterns.
  - Installed scanner binaries (gitleaks, Betterleaks, TruffleHog, Kingfisher, Titus) are used as EXTRA engines in the pre-push scan only, offline, with verification off.
- **D305** `active` Architecture:
  - A: one `core/secrets` masker behind the three sink seams (`core/output`, `core/fs-atomic`, request layer/transports), with a static sink test, a canary test for every command and the exact-value env layer;
  - B: an outbound PreToolUse guard for send-class calls: anchored hit = deny, contextual-only = ask (Claude/OMP) or deny (Codex), error/timeout/missing data = deny; `onFailure: block`;
  - C: a pre-push scan of unpushed commits;
  - D: the YES-allowlist with HMAC + salt, files 0600, `calmer secrets allow <id>` only from a TTY by typing YES, 30-day default expiry (365 max), shown in doctor, and the agent can never add entries;
  - E: the mask format `ghp_****…(40)`;
  - F: fail closed for external sends on missing, corrupt or stale data.
- **D306** `active` Update path: `scripts/secrets-refresh.mjs`, monthly, maintainer-run locally, with an SPDX allowlist, round-trip, ReDoS sweep, recall floor and notices; the self-healing contract `secrets.pattern-data` (age warning at 60 days, failure at 120).
- **D307** `active` Placement:
  - wave 1: the engine, mask, core rules, dataset v0, sink/canary tests, fail-closed;
  - wave 2: refresh/converter/licence gate, allowlist store, `secrets allow`, the doctor line, K send class, mutants;
  - wave 3a: the outbound guard + `onFailure`, the pre-push scan;
  - wave 4: CT uses the same masker.
- **D308** `active` Defaults accepted: MIT/Apache data bundled with notices; contextual hits ask on Claude/OMP and deny on Codex; the allowlist expires after 30 days by default; Codex is best effort.
- **D309** `active` Model-visible masking in v2.0.0 (owner: "now"): Claude PostToolUse `updatedToolOutput` and OMP `tool_result` replace tool results with masked text before the model sees them; Codex is best effort or unavailable (verify in wave 0). Design details are folded into the plan; the exact client APIs are verified in wave 0.
- **D310** `active` Stated limits: model-provider traffic outside tool results, client logs and Codex hosted tools are beyond Calmer.

## Plan rev 10 full review (owner answers 2026-11-27; reports: local://plan10-review-{arch,reliability,simplicity}.md)

- **D311** `active` Apply every fix from the three reports, plus the safe simplifications:
  - arch M1 (`disjoint` also rejects overlapping path prefixes across changes; explicit `handoff` entries; generated files single-owner);
  - arch M2 (a `send` class from GC's `guardPatterns()`; core keeps only neutral git forms; the generator fails on an unclassified text-carrying op);
  - arch m3-m6;
  - arch S1-S5 (`coverage` only in the conversion; one generator runner; `order` inside `archive`; no `aliases`/`deprecated` until the first rename; drop `INDEX.md`/`index` if a wave-0 probe shows `openspec list --specs` suffices);
  - simplicity G2-G6 (a result-masking shell prefilter; a lazy allowlist key; one `decide` for the authority and secret tables; trimmed OMP install rows; contribute uses `core/preview` and the request layer);
  - reliability M1 (deny writes containing a mask token), M2 (`document` vs `machine` sink modes; byte-exact restores), M4 (expand `$VAR`, read `@file`, ssh/scp/nc/publish are send-class), M5 (exec always pipes; crash handlers through the masker; split-write and throw canaries; hex/wrapped base64), M6 (noreply author/committer; a private-strings scan of diff, messages, branch and text), M7 (list-endpoint read-back; record the number right after POST; fork readiness and `parent` check; digest binds base/head/login), M8 (refuse `secrets allow` with a client ancestor; a Codex `forbidden` prefix), m1 (always-ask for `npm run dev:omp` and `npm run merge`);
  - reliability simplifications 2 (delete tier 3) and 6.
- **D314** `active` Stale pattern data (> 120 days) only warns loudly; deny only for missing, corrupt, hash-mismatched, < 1,000 rules or failing self-tests. Local classes fall back to the core rules.
- **D315** `active` (amended by D752: no external scanner runs in 2.0.0) All ten sources stay in v2.0.0. The external scanner binaries stay as extra pre-push engines.
- **D316** `active` Kept:
  - the display-time second masking pass;
  - the network skills-exclusion check;
  - slash surfaces for all 13 commands;
  - the explicit contribute slash;
  - the `printed` stamp, dropped only if wave 0 shows the client question carries a full part.

## Plan rev 11 full review (owner answers 2026-11-27; reports: local://plan11-review-{arch,reliability,simplicity}.md)

- **D319** `active` The result prefilter is dropped (supersedes G2 for tool results). Node masks every tool result; above a size cap it masks the first and last 256 KB. Wave 0 measures the per-call cost.

## Plan rev 12 full review (owner answers 2026-11-27; reports: local://plan12-review-{arch,reliability,simplicity}.md)

- **D325** `active` Large tool results are masked whole, in chunks (256 KB, 4 KB overlap) under a time budget of about 3 s. The unscanned rest is cut and replaced with "N MB were not checked for secrets and were not shown". Wave 0 records whether each client truncates before or after the hook.

## Plan rev 15 full review (owner answers 2026-11-27; reports: local://plan15-review-{arch,reliability,simplicity}.md)

- **D347** `active` A client that cannot mask failed-call output gets a stated limit in the README and in `doctor`; the release does not wait.

## Plan rev 17 full review (owner answers 2026-11-28; reports: local://plan17-review-{arch,reliability,simplicity}.md)

- **D354** `history` (superseded by D358) Large pushes: scan results are cached per commit id in the Calmer home; a late judgement saves what it scanned, and a retry continues from there. The reason reads "the push is too large to check in one go; run it again", with an attempt counter. Codex gets the terminal command `calmer scan-push`, which has no deadline. Test: a 200 MB push finishes within three tries.

## Plan rev 18 full review (owner answers 2026-11-28; reports: local://plan18-review-{arch,reliability,simplicity}.md)

- **D358** `active` Large pushes (supersedes the rev 17 retry loop and `scan-push`):
  - The hook never saves a partial scan. A push the hook cannot finish in time is denied on every client with "too large to check here: run `calmer secrets scan`".
  - The agent may run it itself in Bash.
  - `calmer secrets scan` with no argument scans exactly what the next push to the target remote would send, with no deadline. It saves per commit, and per blob for a diff over about 5 MB.
  - There is no separate `scan-push` command and no attempt counter. `core/secrets/pushscan.mjs` and the cache move to slice SM; H1 only wires the hook.
- **D359** `history` (superseded by D425) Scan cache:
  - The key is the commit id plus a hash of the dataset content, the masker version, the exact-layer digest, the allowlist digest and the engine set. Tags use the tag object id.
  - A commit with any hit, allowed or not, is never cached as clean.
  - Each entry carries `HMAC(secrets.key, …)`. The key is now created at the first cache write or block record, whichever comes first. Entries older than 90 days are deleted when a new one is written.
  - The cache is in the §2 state tree and has an `assets/sinks` `machine` entry with `v`, owned by SM. It sits in the protected home; a test checks that an agent write asks.
  - Test: a new `.env` value in an already-cached commit is found on the next pass.
- **D360** `active` Push range:
  - The push range is computed against the target remote only (`--not --remotes=<target>`).
  - `git update-ref refs/remotes/**`, `git remote add` and `git remote set-url` ask.
  - Case: a fake remote ref written with `update-ref`, then a push.

## Plan rev 19 full review (owner answers 2026-11-28; reports: local://plan19-review-{arch,reliability,simplicity}.md)

- **D366** `active` Refused pushes carry a range by record id.
  - The hook writes a block record with the exact resolved refs and target remote. The fixed reason names it: "run `calmer secrets scan <id>`".
  - `secrets scan <id>` scans exactly that record's range. The no-argument form stays for the current branch.
  - When the hook cannot resolve the refspec or target, it scans the superset: all local refs not in the target's tracking refs. It honours `pushInsteadOf`.
  - Test: a `--all` push is denied, `secrets scan <id>` runs, and the retry passes.
- **D367** `active` Allowlisted hits (supersedes "never cached as clean").
  - A commit whose only hits are allowlisted is cached as clean.
  - The key carries a digest over the active allowlist entries only, so an expiry changes the key and forces a rescan.
  - A commit with an un-allowed hit is never clean.
  - Test: allow, scan, expire, rescan.
- **D368** `active` HMAC stays, and the exact-layer digest becomes an HMAC under `secrets.key`, not a plain hash.
  - The key file is created atomically: temp file, then `link()`. A loser on EEXIST reads the finished file.
  - Stated limit: an agent can read the 0600 key as the same user, so only the protected-path ask stops a forged entry.
- **D369** `active` The exact-layer digest has fixed inputs: the `.env` files, key files and a fixed name list, never the whole process environment. Test: the real hook and the real CLI with different environments produce the same key.
- **D370** `history` (superseded by D425) Per-blob saving is dropped (17(af) superseded). A killed scan loses at most one commit.
- **D372** `active` `secrets scan` output: at most 50 hits, then "N more". Previews are at most 120 characters. A canary case checks that the output holds no value, no base64 and no last 4 characters. Re-masking an already-masked preview is stable.

## Plan rev 20 full review (owner answers 2026-11-28; reports: local://plan20-review-{arch,reliability,simplicity}.md)

- **D376** `active` Push records leave `secrets-allow.json`.
  - Each record is its own file, `state/scan/push/<id>.json`, owned by SM, with a `machine` sink entry and an HMAC.
  - The id is content-addressed: a hash of the tips and the target remote. Reuse therefore needs no read.
  - Records are written by temp file and rename and deleted after 30 days.
  - `secrets scan <id>` refuses a record whose repo identity differs from the cwd's.
  - `secrets allow <id>` fails naturally with "unknown id"; no refusal rule.
  - If the record write fails, the reason carries no id.
- **D377** `history` (superseded by D425) Scan cache layout.
  - One append-only file per key, `state/scan/<key-hash>.log`, holds one short line per clean commit id, with a truncated MAC.
  - The hook loads it once into a set.
  - The 90-day rule is one delete per file.
  - A 100,000-commit fixture: a fully cached range passes the real hook in under 1 s.
- **D378** `active` The superset fallback covers `refs/heads/**` and `refs/tags/**` only; a `--mirror` push adds all refs. A hit in a ref the command does not name is reported by `secrets scan <id>`. Test: a secret in a `refs/calmer/pruned/**` pin does not block `git push origin feature`.
- **D379** `active` Push scan and `secrets scan` use file-derived exact values only.
  - The verdict is a function of the key.
  - Stated limit: a value that exists only in the environment is not checked by the scan and not remembered by the cache. It is still masked in output and still checked by the outbound-send scan, which has no cache.
- **D380** `active` The active-allowlist digest covers entry ids and expiry times, independent of order. A case checks that an unrelated allow invalidates and the rescan passes.
- **D382** `active` The `secrets scan <range>` form is dropped; the forms are no argument and `<id>`.
- **D383** `active` With no key file, the hook reads no cache and never creates the key.

## Plan rev 21 full review (owner answers 2026-11-28; reports: local://plan21-review-{arch,reliability,simplicity}.md)

- **D387** `history` (superseded by D425) Scan log robustness: the loader and `appendLine` treat a final fragment without a newline as absent; the appender writes a leading newline when the file does not end in one; a line with a bad MAC only means a rescan. Stated in §12a, with one test (a killed append, a second append, a read).
- **D388** `active` `secrets scan <id>` always computes the range from the record's `tips` and `remote` and never trusts a stored range. Test: a record with edited tips scans exactly those tips and saves nothing for others.
- **D389** `active` The push record id hash covers the repository identity, the sorted tips and the remote name (stated explicitly).
- **D390** `active` Accepted limit: an agent can read commit ids of other repositories in `state/scan/push/`; the HMAC stops a forged file.
- **D391** `active` Wave 0 asserts the atomicity of one `O_APPEND` line ≤ 4 KB on macOS and the Linux containers. The README says the Calmer home must not live on NFS or a cloud-synced folder.
- **D392** `active` Ref names in `secrets scan` output: printed as `heads/<first 40 characters>` after the posted-text class filter, with `\u` escapes for every rejected character. A name that looks like a token prints as a label such as `<ref #3>`. Canary: a branch named `ghp_…` and a branch with U+202E and ESC; the output holds neither.
- **D393** `history` (superseded by D425) Scan-log lines carry no date. A line is valid as long as its key matches, and any change of dataset, masker, exact values, allowlist or engines yields a new log file.

## Plan rev 22 full review (owner answers 2026-11-28; reports: local://plan22-review-{arch,reliability,simplicity}.md)

- **D398** `active` Ref names:
  - `refname.mjs` runs the masker on the full name first, labels the name if anything changes, and truncates to 40 characters only after that. Canary: a 100-character token-shaped branch whose first 40 characters match no rule alone.
  - The label is `<ref>` with no number, because the commit id is in the same line.
- **D399** `history` (superseded by D425) The scan-log loader ignores empty lines; this case is added to the killed-append test.
- **D400** `active` The masker version in the cache key is derived from the plugin version plus a digest of the `core/secrets/*.mjs` sources, never typed. A mutant edits a masker source and expects a rescan.
- **D401** `history` (superseded by D425) `secrets scan` touches a log file after a pass that found everything cached; the hook stays read-only.

## Plan rev 23 full review (owner answers 2026-11-28; reports: local://plan23-review-{arch,reliability,simplicity}.md)

- **D404** `active` The push scan's diff command is fixed in the plan: `git diff-tree -r -p --root -m --no-renames --no-ext-diff --no-textconv --text`.
  - Binary blobs are read as text, up to 10 MB per blob. A larger blob is denied with "too large to check here".
  - Tests: a secret in a file marked `-diff` in `.gitattributes`, one in a file with a NUL byte, and one in a merge-conflict resolution; each must be found.
  - A mutant drops `--text`.
- **D405** `history` (superseded by D410) The masker version is a digest of the import closure of `pushscan.mjs`, `engine.mjs` and `mask.mjs`, with a named exempt list (`refname`, `status`, `text-classes`).
  - A test walks the closure and fails when a file is in neither the digest nor the exempt list.
  - A mutant edits a file under a subfolder and expects a new log.
- **D406** `history` (superseded by D425) Log ageing by mtime:
  - The deleter never removes the log of the key being created or of any key the process has just used.
  - A failed touch (read-only state) is ignored.
  - A deleted log under a running hook reads as a cold cache.

## Plan rev 24 full review (owner answers 2026-11-28; reports: local://plan24-review-{arch,reliability,simplicity}.md)

- **D410** `active` Masker version (supersedes the rev 23 import-closure rule): the plugin version plus a digest of the bytes of every file under `core/secrets/**` and `assets/data/**`, with no exempt list and no import walk. Removed: the closure walker and its test, the exempt list, `scancache`'s exported list, the dynamic-`import()` rule that existed for it, and mutants M12 and M14. A single mutant replaces them: editing any file under `core/secrets/` must produce a new log. Accepted: an edit to `core/exec.mjs` during development does not force a rescan; a release changes the plugin version.
- **D411** `active` Merge commits are read with `-c` (combined diff: only lines present in none of the parents) instead of `-m`. The prefix columns are handled. A C81 fixture has each parent holding a clean version and a secret introduced only in the resolution.
- **D412** `active` The hook streams each file's diff part and stops git at the 10 MB cap, so memory stays near 10 MB plus the window (asserted in C82).
- **D413** `active` The dataset digest is taken over the bytes the loader actually read; with `assets/data/**` hashed wholesale this needs no separate list.

## Plan rev 25 full review (owner answers 2026-11-28; reports: local://plan25-review-{arch,reliability,simplicity}.md)

- **D416** `active` An unreadable push is denied: the scan requires exit status 0 from `git rev-list` and `git diff-tree` and a complete stream.
  - Any other outcome (a missing object, a shallow boundary, a corrupt repo, git killed or failing mid-stream) is a deny with the fixed reason "could not read the push; run `calmer doctor`", and is never cached.
  - git runs with `GIT_NO_LAZY_FETCH=1` and `GIT_TERMINAL_PROMPT=0` so a hook never fetches objects over the network; wave 0 probes that the installed git honours them.
  - Cases: a missing object, a shallow boundary, and a stub git that exits 1 after half a part.
- **D417** `history` (superseded by D425) Binary merge parts: the `-m` re-read covers only the paths whose combined part prints "Binary files … differ" (`git diff-tree -m … -- <path>`), under the same cap and deadline. Mode-only, deletion and empty-file parts are not re-read, and a "Subproject commit" part counts as no content.
- **D418** `active` The secret dataset lives under `assets/data/secrets/`, inside the digested folder, and a repo rule asserts that the dataset files are inside it. This settles reading (aq): there is no separate `assets/secrets/**` digest.
- **D420** `active` One reader parses single-parent and combined parts; the column count comes from the hunk header.

## Plan rev 26 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan26-review-{arch,reliability,simplicity}.md)

- **D425** `active` Push scan becomes one cleared record per push. This supersedes the per-commit scan cache, the per-key `.log`, `appendLine`, per-line MACs, the torn-line and empty-line rules, mtime ageing and its in-use rule, the 100,000-commit fixture, the wave-0 `O_APPEND` probe, the per-path `-m` re-read in the hook and mutant M16.
  - The record is `state/scan/push/<id>.json`. The id is a hash of the repository identity, the sorted tips, the target remote and a `scanEpoch`: the plugin version, a digest of `core/secrets/**` and `assets/data/**`, the exact-layer HMAC, the active-allowlist digest and the engine set.
  - The hook scans within its deadline. On a deny it writes the record uncleared.
  - `calmer secrets scan <id>` (no deadline, and it reads binary merge parts with `-m`) sets `cleared: true` under an HMAC when the whole range is clean.
  - The hook allows a push when a cleared record with a valid HMAC and the same epoch exists.
  - A merge whose combined part prints "Binary files … differ" is denied in the hook with the existing "too large to check here" reason.
  - Kept: the fixed diff command, the `-c` reader, the any-git-failure deny, the 10 MB cap, the shallow rule, the HMAC and the protected-path ask.
  - Accepted cost: a changed tip or remote rescans the whole range.
- **D427** `active` Reading (au) is rejected: there is no `doctor` push line. The "could not read the push" reason names `calmer secrets scan`, which prints copy (31) on failure.

## Plan rev 27 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan27-review-{arch,reliability,simplicity}.md)

- **D438** `active` Fixes:
  - The push-record HMAC covers the id, tips, remote, repository identity, epoch and `cleared`. The hook recomputes the id from its own resolved push and compares the record's fields, not only the file name.
  - `secrets.key` joins the exact layer's file list, so a read shows it masked.
  - Block records move to `state/scan/block/<id>.json`, written by temp file and rename, same shape as push records. `secrets-allow.json` holds only the user's allow entries.
  - The binary-merge deny has its own phrase: "too large or binary to check here".
  - `integrity.json` is named a tripwire, not integrity protection, in the README and `doctor`.
  - The token-type line is advisory: it prints the prefix class only and never the token. The guidance requires that the agent's `gh` has no owner login (`GH_CONFIG_DIR`) and does not apply to cards with agent merges (`scoped`).
  - `core/data.mjs` checks the schema for each line of a `.jsonl` file.
  - The future migration is a command `calmer migrate` with preview and `--apply <preview-id>`; `doctor` stays read-only and only points to it (supersedes `doctor --fix`).

## Gate 1 (security review of the plan, rev 29) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-{locks,secrets,outbound,supply,security-scan-report}.md)

- **D450** `active` (amended by D752: Codex masks no MCP result either) Codex masking limit:
  - On Codex only MCP results are masked (`updatedMCPToolOutput`); shell and patch output reach the model as they are.
  - The README and `doctor` state this. Locks and the push scan still work on Codex, and the release does not wait.

## Gate 1 second pass (rev 30) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-pass2-{locks,secrets,outbound,supply}.md)

- **D457** `active` Secrets:
  - N1: a HMAC'd `state/scan/remotes/<repo-id>.json` maps each remote to its push-URL identity. It is written by `init` and by every scan, and a missing or different entry gets the bare-URL rule.
  - N2: a `git push` carrying `-c`, `--git-dir`, `--work-tree`, `--namespace`, `--repo`, `--receive-pack`/`--exec` or a `GIT_*` word is denied with "run a plain git push".
  - N3: the file operands of `gh release create` and `gh gist edit --add` are class-1 sends. An archive signature (gzip, zip, xz, zstd, bzip2, 7z) gets the unresolved-carrier result. `--notes`, `-n`, `--notes-file`, `--title`, `-t` and `--desc` are class-1 text flags.
  - N4: the race with a background job or a second session is a stated limit in v2.0.0. In v2.1 the `updatedInput` rewrite sends the scanned bytes and pushes the scanned sha.
  - N5: a submodule push is denied only when the effective recurse mode (the flag, then `push.recurseSubmodules`, then `submodule.recurse`) is on-demand or only and the range changes a gitlink.
  - N6: each leaf is scanned as `<key>: <value>`, and key names are masked before the replacement and before the record.
  - S8: base64 runs split by single newlines are joined. The §12a sentence about encodings is corrected, because the pattern rules never see decoded text.
  - S2: the README and `doctor` state that a parallel hook from another plugin can show the raw text to the model.

## Gate 1 sixth pass (rev 34) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D480** `active` Outbound:
  - P6-O1, option (i), chosen because security comes first and the option reuses the existing scope-facts read. A GraphQL mutation's node id is resolved through the scope-facts read. An MCP write tool's `owner` and `repo` fields are read. A target that stays unknown counts as the upstream while a `contrib/<id>` record exists. Two legs are added to C222.

## Gate 1 seventh pass (rev 35) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D486** `active` P7-O1: one clause in copy item (51) and at l.333: "the question for a text that comes from a file shows the command, not the text: read the file first, or send replies with `pr round`".
- **D487** `active` P7-O2: in reading 17(bp), a target that the call names in a form the reader cannot map counts as unknown. The working-directory fallback applies only to a call that names no target. Add one C222 leg (`repositories/<id>/…`).

## history §R, point 13: Secret masking: what this plan reads into "Secret masking design"

- **D612** `plan-reading` 13(a) **Dataset v0.** The decision puts "dataset v0" in wave 1 and defines nothing; this plan reads it as a hand-written set in the final format (`v0.jsonl`: the 11 core rules plus the vendor-prefix rules of the report's §1, with examples; simplicity S6), loaded by the same loader and replaced by the generated shards in wave 2, with a superset test that the generated shards match every example of v0; slice SC writes it.
- **D613** `plan-reading` 13(b) **Shards.** The report has one `dataset.json` of 539 KB; this plan splits it into shards of at most 250 lines, because every file is at most 300 lines, data included (§1).
- **D614** `plan-reading` 13(c) **Where the refresh tool lives.** The decision names `scripts/secrets-refresh.mjs`; `scripts/` ships inside the plugin and the tool uses the network, so it is `tests/tools/secrets/refresh.mjs` with `npm run secrets:refresh`.
- **D615** `plan-reading` 13(d) **Stale.** Decided by "Plan rev 10 full review": data over 120 days old only warns, loudly; this plan keeps the contract's warning ages of 60 and 120 days.
- **D617** `plan-reading` 13(f) **The switches.** Decided by "Plan rev 10 full review": `CALMER_GUARD=off` switches off the locks only, and `CALMER_SECRETS=off` the outbound guard, the push scan, the write guard and the result masking; the masking inside Calmer's own commands has no switch.
- **D618** `plan-reading` 13(g) **Slices.** The report puts the allowlist store and `secrets allow` "with config slice C" and the doctor line in wave 2; this plan gives them to a new slice SM so that C's files do not grow, gives the masker core to a slice SC in wave 1 (arch m5), and H2 prints the Secrets line in 3b, because `doctor` is built there.
- **D620** `plan-reading` 13(i) **Own numbers.** The use of the 3-per-MB floor for BLOCK on the repository's files is this plan's reading; the size of the secret table is printed by the tests (15(a)).
- **D621** `plan-reading` 13(j) **A fifth contract kind.** `secrets.pattern-data` is an in-process check of a local file, so the contract table of §10 gets a kind `data`.
- **D622** `plan-reading` 13(k) **Owner merges.** `core/secrets/**` and `commands/secrets.mjs` join the owner-merge list (§13), because a weakened masker is the same risk as a weakened lock; `assets/secrets/**` does not, so the monthly refresh pull request is merged through the gate; say if you want it on the list. [Changed in revision 26: the dataset is in `assets/data/secrets/` ("Plan rev 25 full review"), and it is still not on the list.]
- **D623** `plan-reading` 13(l) **Open facts.** The report marks as unverified or unmeasured the hook p95 with a real process start, whether Claude's `PostToolUse` result replacement covers Bash and Read, whether OMP's `tool_result` can replace content, whether any Codex hook can, and whether a client truncates a large result before or after the hook; wave-0 item 15 reads them (point 3). Veles's live verification, the DataDog scanner and the algorithm of the Cloudflare and Atlassian checksums stay unverified and block nothing.
- **D624** `plan-reading` 13(m) **Age at the tag.** `validate release` refuses data older than 60 days, the contract's warning age, so that no release ships a warning; a refresh pull request may be needed before the tag.
- **D625** `plan-reading` 13(n) **Examples in the dataset.** Each rule's own examples are committed in the shards, because the round-trip test needs them, and the sources commit theirs; whether GitHub push protection accepts a push that holds token-shaped examples is unverified. If it refuses one, the refresh tool stores each example in two parts that the loader joins, which is for the first refresh to settle.

## history §R, point 14: Plan rev 10 full review: what this plan reads

- **D629** `plan-reading` 14(f) **The lazy key.** The review says to create the key at the first `secrets allow`; the block record that `allow` copies carries a mac made with the key, so this plan creates the key with the first block record (the first blocked send), and a user who is never blocked has no key file.
- **D631** `plan-reading` 14(i) **Age at the tag.** Stale data denies nothing at run time ("Plan rev 10 full review"), but 13(m) still refuses data over 60 days at the tag, a release rule and not a user-facing denial; drop 13(m) if age should block nothing at all.
- **D632** `plan-reading` 14(j) **The `send` class.** The review adds `send` to GC's class list; a `pr` step that posts a body is a lock class and a send, so this plan lets an operation carry `send` besides its lock class.

## history §R, point 17: Plan rev 13 full review: bookkeeping readings

- **D670** `plan-reading` 17(af) **Per blob.** The decision saves "per blob for a diff over about 5 MB". This plan reads a blob as the diff of one changed file, keyed by its old and new blob ids (the old id is empty for an added file) and by the same cache key as a commit; a commit is saved as clean when all its file diffs are clean, so a kill loses at most one file diff (§6, appendix §D4). [Replaced in revision 20: "Plan rev 19 full review" drops per-blob saving; a killed scan loses at most one commit, and the cache holds one entry per commit or tag (reliability Q1; §6, appendix §D4).]
- **D671** `plan-reading` 17(aj) **The record id.** The decision said that the id is a hash of the tips and the target remote, and that `secrets scan <id>` refuses a record whose repository identity differs from the current one. Two repositories with the same tips and remote name would then share one file and one of them would be refused by its own id, so this plan hashed the repository identity into the id too (`<host>/<owner>/<repo>`, or `local/<hash>` without an origin), so that each repository has its own file (§6, appendix §D4). [Settled in revision 22: "Plan rev 21 full review" states that the id hash covers the repository identity, the sorted tips and the remote name (reliability W5; §6, appendix §D4).]
- **D672** `plan-reading` 17(al) **Printing a ref name.** The decision prints `heads/<first 40 characters>` after the posted-text class filter and a label such as `<ref #3>` for a name that looks like a token. This plan reads "looks like a token" as a name that the shared masker would change; counts the 40 characters on the name before the escapes and ends a cut name with `...`; numbers the label by the ref's place in the heads and tags sorted by name; and applies the classes of the posted-text filter (§8) in SM's own function, because SM is in wave 2 and GO's class table in wave 3a (§12a, appendix §D4). [Deleted in revision 23: "Plan rev 22 full review" moves the class table and the filter to the shared module `core/text-classes.mjs` in wave 1, so that SM's `refname.mjs` imports it and no `\p{…}` copy ships, runs the masker on the full name before the cut and prints the label `<ref>` with no number (arch M1; reliability X2, O1; reading 17(an); §12a, appendix §D4).]
- **D674** `plan-reading` 17(aq) **The folders of the version.** The decision hashes `core/secrets/**` and `assets/data/**` into the masker version and ties `assets/data/**` to the dataset. In this plan the pattern dataset and its manifest are in `assets/secrets/`, and `assets/data/` holds the owners, the topics, the reviewers and the class table. This plan hashes both folders as decided, takes the dataset part of the key from the bytes that the loader read from `assets/secrets/`, and so leaves no pattern or class data outside the key; an edit under `assets/data/` costs a rescan in development (§12a, appendix §D4). [Settled in revision 26: "Plan rev 25 full review" puts the dataset in `assets/data/secrets/`, inside the digested folder, with a repo rule of SC that asserts it; there is no separate `assets/secrets/**` digest (architecture Q1; §12a, appendix §D4).]
- **D675** `plan-reading` 17(ad) **What the hook writes.** The decision says that the hook never saves a partial scan. This plan reads it as: the hook writes nothing to the scan log, and `calmer secrets scan` is the only writer of it, so a hook pass that finishes inside the deadline saves nothing either; the one file that the hook writes is the push record of a refused push. If the owner wants the hook to save a complete pass, that is one added append after a full scan (§6, appendix §D4). [Closed in revision 27 ("Plan rev 26 full review under the owner priorities"): the scan log is gone, so the hook has nothing to save in it; the hook writes the push record of a refused push, uncleared, and only `calmer secrets scan` clears it; the new readings are 17(av) and 17(ah)]
- **D676** `plan-reading` 17(ak) **The 90 days of a log.** The decisions: the 90-day rule is one delete per file with no date on a line ("Plan rev 21 full review"), `calmer secrets scan` touches a log after a full cache hit while the hook stays read-only ("Plan rev 22 full review"), and the delete spares the log of the key being created or used and ignores a failed touch ("Plan rev 23 full review"). This plan counts the 90 days from the last modification, an append or a touch: a log that no scan has extended or confirmed for 90 days holds no recent work, and a deleted log costs one rescan (§12a, appendix §D4). [Closed in revision 27 ("Plan rev 26 full review under the owner priorities"): there is no log and no 90 days; a push record is deleted 30 days after its time, when a push record is made]
- **D677** `plan-reading` 17(au) **The advice of the reason.** The reason sends the user to `calmer doctor`, which had nothing to say about a push. This plan lets the Secrets line of `doctor` repeat the read of the current branch's push range with the same reader and the same git environment, and print the line of copy item (31) when it fails; it prints nothing when the read succeeds. If you would rather keep `doctor` as it is, the reason can name `calmer secrets scan`, which already reads that range (§12a, appendix §D4). [Rejected in revision 27 ("Plan rev 26 full review under the owner priorities", reliability Q, simplicity §3): `doctor` has no push line; the reason of an unreadable push names `calmer secrets scan`, which prints copy item (31) when it cannot read the range]
- **D679** `plan-reading` 17(ae) **The range with no argument.** The decision says that no argument scans what the next push to the target remote would send, that the form with an id scans the range of a refused push, and that `<range>` is dropped. This plan reads the no-argument form as the tip of the current branch against its push remote (`pushRemote`, then `remote.pushDefault`, the upstream remote, then `origin`). A push of other refs (`--all`, `--tags`, another branch) is checked by the id that its refusal names (§6, appendix §D4). [Closed in revision 29 ("Plan rev 28 full review under the owner priorities"): the decision removes the no-argument form of `calmer secrets scan` and its push-remote chain, so the reading has no object]

## appendix §F3: the readings of this plan

- **D704** `plan-reading` **17(ag) The output of `calmer secrets scan`.** `scan-push` printed counts, rule labels and places, and `secrets scan` printed the masked preview too. The decision merges them and names no output, so this plan keeps the output of `secrets scan`: commit, file and line, rule label and masked preview of each hit, never the value, at most 50 hits and then "N more", and previews of at most 120 characters. Run by the agent, it is a tool result and passes through the mask (§6, §12a).
- **D705** `plan-reading` **17(ah) The push record.** The decision gives the record its own file, `state/scan/push/<id>.json`, with the exact resolved refs and the target remote. This plan stores the commit ids of those refs (a tag's object id for a tag), the remote name (none for a bare URL), the repository identity, the `scanEpoch`, the `cleared` flag, the time and an HMAC, and no ref name and no URL, because either could hold a token (§12a canary). When the key or the record cannot be written, the reason names `calmer doctor` in place of the scan and its id (§6, appendix §D4; reading 17(bd)).
- **D706** `plan-reading` **17(ai) The fixed name list.** The decision says that the exact-layer digest has fixed inputs, the `.env` files, key files and a fixed name list, never the whole environment, and that the push scan and `secrets scan` use file-derived values only, so that a value that exists only in the environment is outside both the check and the cache. This plan reads the name list as credential file names that `exact.mjs` reads besides the `.env` and key files, and adds `secrets.key` to the list, so that a read of the key file shows it masked (appendix §D4).
- **D707** `plan-reading` **17(an) The class module.** The decision names `classify(char)` with the combining-mark, ZWJ/ZWNJ and space rules and a wave-1 case that a ref name with U+202E prints escaped, while `refname.mjs` is SM's and comes in wave 2. This plan gives the module one function that applies the rules to a text and one that writes a refused character as a `\u` escape, so that the case runs on the module in wave 1 and on `refname.mjs` in wave 2 (C80); Main may merge the two functions when it freezes the signature (§8, §14).
- **D708** `plan-reading` **17(ap) The 10 MB cap.** The decision reads a binary blob as text up to 10 MB and denies a larger blob with "too large to check here". This plan measures the cap on the bytes of one file's part of a commit's diff, which is what the hook must read (a new file's part is its size; a 20 MB file with a one-line change is small), and applies it in the hook only: `calmer secrets scan` has no deadline and no cap, so the reason's advice works. A cap in the command too would leave a large file that nothing can check, and the owner would push it from their own terminal (§12a, appendix §D4).
- **D709** `plan-reading` **17(ar) The `import()` rule.** The decision removes the dynamic-`import()` rule that existed for the closure. The only text that tied the closure to such a rule was a clause of case C83, and this plan removes that clause. The sink test's own rule against an `import()` with a non-literal argument (appendix §D, sink and canary tests) predates the closure and stops a sink from hiding in one, so it stays.
- **D710** `plan-reading` **17(as) Merges that hold a binary part.** On git 2.56.1 a combined diff (`-c`) ignores `--text` and prints `Binary files differ` for a NUL file, a `-diff` file and a binary file that only the merge adds, so a secret resolved into one would hide. The decision denies such a merge in the hook with its own phrase, "too large or binary to check here: run `calmer secrets scan <id>`"; that command reads the path with `-m`, which honours `--text`, with no cap and no deadline. The price is one denial and one command for such a merge (§12a, appendix §D4).
- **D711** `plan-reading` **17(at) The shallow boundary.** The decision names a shallow boundary among the pushes that cannot be read. git exits 0 there and reads the boundary commit as a root commit (probed on git 2.56.1), so the status cannot see it. This plan reads it as a commit of the range that has no parent and is listed in the shallow file; an orphan root commit in a shallow clone is not listed and is read in full, so it never meets a deny that `calmer secrets scan <id>` could not clear. The stricter alternative is to deny every push from a shallow clone (§12a, appendix §D4).
- **D712** `plan-reading` **17(av) Which denials write the record.** The decision says that on a deny the hook writes the record uncleared. This plan reads it as the four denials that `calmer secrets scan <id>` can read again: a pass that the deadline cuts, a part over 10 MB, a merge with a binary combined part and a push that git cannot read (reading 17(bd)). A hit gets the block record of §12a (§6, appendix §D4).
- **D714** `plan-reading` **17(ay) Block record shape.** The decision gives block records "the same shape as push records". This plan reads it as the same kind of file: its own file `state/scan/block/<id>.json`, written by a temporary file and a rename, with `v`, `id`, `at` and `mac`. The fields that a block needs stay its own (`rule`, `repo`, `file`, `salt`, `preview`), because `calmer secrets allow` copies the salt and the mac from them (§12a, appendix §D4).
- **D715** `plan-reading` **17(ba) Plain punctuation.** The decision lets the free line of a reply hold "letters, digits, spaces and plain punctuation only". This plan reads "plain punctuation" as the Unicode class P, held by `core/text-classes.mjs`, so that other scripts keep their own marks, and refuses every symbol (class S: `<`, `>`, the backtick, `$`, `+`, `=`) and every emoji, together with `[`, `]`, `\` and the pair `&#`, which the decision lists although they are punctuation or part of a pair (§8).
- **D717** `plan-reading` **17(bd) What the removed no-argument scan leaves.** The decision removes the no-argument `calmer secrets scan` and does not say what three things that used it become. This plan reads them so: a push that git cannot read gets a record and names `scan <id>`, so that the scan's own line (31) says why; the key is made by the first record that the hook writes, a block record or a push record, because the first record that `scan` clears can no longer come first; a failed write gives one sentence that names `calmer doctor`.
- **D719** `plan-reading` **17(bf) What the record binds.** "Cleared records bind the range base and the release." This plan reads the base as the sorted tips of `refs/remotes/<target>/*` at the time of the scan, hashed into the record id, and the release as the plugin version that the `scanEpoch` already holds; `calmer secrets scan <id>` refuses a record of another epoch (appendix §D4).
- **D720** `plan-reading` **17(bg) Decoded for the exact layer.** The decision decodes "UTF-16 and nested encodings for the exact layer". This plan reads it as: exact values are looked for in base64 runs of at least 24 characters, two levels deep, and in UTF-16 text with a byte-order mark, within the caps; the patterns are not run again over decodings, and hex and other encodings stay a stated limit (§12a).
- **D722** `plan-reading` **17(bi) Recorded unknown shapes.** "Unknown shapes are masked and recorded." This plan reads "recorded" as one line with the tool name and the key names and never a value, in `state/mask-unknown.<client>`, which `doctor` counts; it is not a failure and never turns the hook red (§12a).
- **D729** `plan-reading` **17(bp) What the target repository of a send is.** The decision says that the send scan runs the private-strings check on a text whose target is the upstream of a `contrib/<id>` record, and that an unknown target counts as the upstream while a record exists. This plan reads the target from `-R`, `--repo`, `GH_REPO`, a URL, a REST path, the node id of a GraphQL mutation (the scope-facts read) or the `owner` and `repo` fields of an MCP write tool. A form that the reader cannot map (a numeric repository id) counts as unknown; the remotes of the working directory apply only to a call that names no target.
- **D737** `plan-reading` **17(bx) What the private-strings check reads.** The decision reads `$HOME` from the account database and runs the recorded `git` with the deny-list variables removed, `HOME` among them. Git finds no global config without `HOME`, so this plan sets `HOME` for that git call from the same database and removes the other variables. It reads the user name from the database as well, because a `USER=` word in front of the CLI would hide it the same way.

## The secret of a hit ends at the token (2026-12-05)

- **D907** `active` A rule with no named secret group takes as its secret the match up to the end of its last group when the rest of the match is only white space, quotes, backticks or `;` `,` `)` `]` `}` `>` `&` `\`. Any other rest (a letter, a digit, `-`, `_`, `=`, `/`) stays in the secret, and a match with no group ends its secret before closing white space. The word after a token stays in the text. The fix is in the engine (`secretSpan`), not in a rewrite of the shipped rules, because the 846 rules with an unnamed group come from upstream datasets and a rewrite would drift from them on every refresh. Before the change 290 of 2,089 shipped examples lost the next word; after it only the five rules of D908 do.
- **D908** `active` Five shipped rules keep the over-masking: `credsweeper/base64-private-key`, `credsweeper/curl-options`, `veles/http/cookie/re-2`, `betterleaks/jwt-base64` and `gitleaks/jwt-base64`. Their own value pattern accepts spaces or line breaks, so the engine cannot tell the end of the token from the next word. Over-masking never keeps a character of a value in clear text. The test `dataset-boundary` names the five and fails when a sixth appears or one of them is fixed.

## Review round 1 (2026-12-05)

- **D752** `active` The review of round 1 settles two points of the secrets controls that the plan text left stale. First, the external scanner binaries (gitleaks, Betterleaks, TruffleHog, Kingfisher and Titus) do not ship in 2.0.0: `core/exec` runs only git, gh and ps, a wider allowlist is a security decision of its own, and the push scan uses Calmer's dataset only, so the epoch of a push carries an empty engine list; the engines are deferred to a later release. This amends D315, which still binds for the ten dataset sources. Second, on Codex no result is masked, an MCP result included: the live probe `tests/fixtures/live/clients/codex-masking.json` shows that Codex 0.134.0 ignores both `updatedToolOutput` and `updatedMCPToolOutput`. This amends D450, which said that MCP results are masked; the README and `doctor` already say that no result is masked. See D304, D309 and D347.
- **D965** `active` The push scan reads the local object of an LFS pointer and scans it like an added file (R2-SE-5, review round 2). A pointer is a blob of at most 1024 bytes whose first line is `version <url>/spec/v1` and which holds one `oid sha256:<64 hex>` line and one `size <n>` line; any other text that only looks like a pointer needs no object. The object is read from `<git common dir>/lfs/objects/<oid[0:2]>/<oid[2:4]>/<oid>`, or from the store that `lfs.storage` names, a relative value being read from the git common dir, as git-lfs does. A missing or unreadable object is an unresolvable source and is denied with the sentence of an unreadable push; an object over the 10 MB part cap is denied with the sentence of a push too large to check. The scan by id reads the same objects. This settles the clause "an LFS pointer SHALL be scanned through its local object" of the requirement "Submodule, LFS and ref routes cannot hide a commit" and D457; D360 still binds for the other routes. A pointer whose object was never fetched on this machine is refused until `git lfs fetch` has stored it: that is a stated consequence, not a gap. Code: `core/secrets/pushlfs.mjs`, called from `scanRange`.
- **D955** `active` The outbound scan reads the program of a command by its base name in lower case (R2-SE-1, review round 2). `/usr/bin/curl`, `/opt/homebrew/bin/gh`, `./curl`, `$HOME/bin/curl`, a quoted path, `CURL` and `GH` are scanned like the bare name, because the shell runs the same program for all of them and the default macOS volume ignores case. The reduction is one function, `programName`, that the extractor calls once for the program word of every command, so curl, wget, ssh, scp, rsync, git and gh share it.
- **D956** `active` The gh extractor finds the group and the verb after any flags (R2-SE-2). A flag before the group or between the group and the verb (`gh -R a/b issue comment`, `gh issue -R a/b comment`, `gh --repo=a/b pr create`, `gh gist -d x create t.txt`) is skipped, with its value when the flag is written alone and is a long flag or a single letter, as the gh command parser does, until the group and the verb are found. The words then go to the existing readers in the order group, verb, others, so the body, file and form readers are unchanged. A call with no verb goes on as typed and is not a send. `--help`, `-h` and `--version` take no value.
- **D957** `active` `gh repo create` with `--push` is refused with the hidden-push text (R2-SE-4). The flag makes the repository and pushes the local history in one gh process, so no push scan can run between the two steps. The refusal tells the user to create the repository and then run `git push`, which the push scan covers. `--push=false`, `--push=0` and a call without the flag are not refused, and no other `gh repo` verb is read. Routing the call through the push scan was not chosen because the remote and the range of the push do not exist before gh creates them.
- **D958** `active` The base64 fields of a contents PUT and of `createCommitOnBranch` are decoded from every place that a body can come from (R2-SE-6): an inline `-f` or `-F content=<value>`, a file named by `-F content=@file`, a JSON body in a file named by `--input`, and JSON given as any form value. The keys are `content` and `contents` at any depth, and `\n`, `\r` and white space inside the value are dropped before decoding, so a wrapped value is read. A body that cannot be read (a missing or unreadable file) or that comes from standard input (`--input -`, `content=@-`) cannot be checked, so the call is stopped with the deciding-field text, as for the other deciding fields. A `content` field is always a deciding field.
- **D959** `active` (amended by D1030: the authority layer and the heredoc check of the upstream guard now reduce the program to its lower-case base name, so the two gaps that this row leaves to other changes are closed) Stated limits of D955 to D958. The outbound scan matches the program word as written once D955 has reduced it; it does not resolve a program that a variable, a command substitution or an alias supplies. The authority layer decides that a call is a send before the scan runs, and its program name drops the directory but keeps the case, so on a case-insensitive disk `SCP` or `CURL` is not asked about; that gap is left to the authority change. The heredoc check of the upstream guard matches the program as it is typed; that gap is left to the owner of that file. `gh repo create --push` is refused as a whole, so a push that the push scan would pass is also refused there.
- **D1075** `active` The review of round 3 for secrets-core (finding R3-SE-5) exempts a vendor-prefixed token from the placeholder-word filter. A match of an anchored rule that starts with the registered vendor prefix of that rule (`ghp_`, `github_pat_`, `glpat-`, `xoxb-` and the others of the dataset) passes no placeholder check, because a random body spells `fake`, `dummy` or `sample` often enough over many tokens, and a real token that the filter drops is neither blocked nor masked. The length and entropy filters of the rule stay. An anchored rule with no registered prefix, such as a URL with a password, and a match that does not start with the prefix keep the placeholder check, as do the contextual rules and the core rules that declare a filter; the exemption of a core rule without a filter is unchanged. See D304 and D311.
- **D1076** `active` The review of round 3 for secrets-core (finding R3-SE-6) makes the masker and the block scan skip terminal escape sequences while they match. The sequences are CSI (`ESC [`, and the 8-bit `0x9B`), `ESC` plus intermediate bytes and a final byte, and the string delimiters `ESC ]` and `ESC \`; the characters of an operating-system command stay text. Offsets are mapped back to the original text, the token characters are masked and the escape bytes stay in the output, so a colour reset does not run on and `grep --color` output cannot let a token through. This is a stated limit, not a claim of full cover: any other byte between the characters of a token (a carriage return, a backspace, a NUL, a zero-width character, a lone `ESC`) still breaks the match in a tool result, and the README and `calmer doctor` say so in one line (copy item RV-990). See D305.
