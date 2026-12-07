# Decisions: locks (part 1 of 3)

## GitHub provider, batch C

- **D024** `active` E15: (b) hooks cover gh pr merge, GraphQL mergePullRequest/enablePullRequestAutoMerge, merge-async and MCP merge tools; server rules (owner-applied) remain the authority.

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D069** `active` Merge guard per client: Claude PreToolUse deny/ask (fail closed: catch every error and deny); Codex PreToolUse deny + optional `~/.codex/rules/rdm.rules` prefix_rule only with consent at init; OMP tool_call extension handler, fail closed.

## Plan review outcomes (local://v2-review-consolidated.md) — owner answers

- **D084** `active` `rdm authority allow-once` is deleted. Merge, prune apply and authority changes go only through the client's native confirmation (Claude ask, OMP confirm, Codex deny with a terminal instruction). rdm's own merge-class commands are in the hook table so the native gate sees them.
- **D086** `active` Codex `~/.codex/rules/rdm.rules`: on by default, shown at init, can be declined.

## Competitive review (local://comp-synthesis.md) — owner answers

- **D108** `active` B1: a minimal write fence in v2.0.0 (Claude + OMP; active only when the repo has live Calmer leases).
- **D109** `deferred` B2: self-protection in v2.1 together with the full fence.
  - **v2.1 (§17):** the rest of B2 (hashing the policy files, a fence for every client; the minimum is in §6)

## Key-point review part 3 (authority + safety) — owner answers

- **D136** `active` Part 3 is approved as presented:
  - merge class only through native confirmation;
  - fail closed;
  - `CALMER_GUARD=off` only from the user's shell, visible in every session;
  - the write fence;
  - wide merge-pattern coverage;
  - automatic merge needs at least one successful required check;
  - untrusted forge text;
  - 0700/0600 modes;
  - the honest README limit + `doctor` rulesets table.
- **D137** `active` HARD LOCKS FOLLOW PREFERENCES: when an action's authority is "ask every time" or "never", the client hook enforces it. This covers commit, push, merge, auto-merge and any other mutating action that has an authority setting. Advisory-only enforcement is NOT acceptable for an action the user configured as locked; the owner has seen agents hallucinate past prose rules. Consequences:
  - The hook pattern table covers `git commit`, `git push` (any ref), `gh pr create`/`gh pr ready` where their authority is locked, and the GitHub write mutations behind them.
  - "Ask every time" → the native confirmation (Claude ask, OMP confirm, Codex deny with a terminal instruction). "Never" → deny.
  - "Allowed for narrow cases" → allow only when the narrow condition holds, else confirm.
  - `status` and `doctor` no longer print "advisory (not hook-enforced)" for configured actions.
  - A test per action × authority × client proves enforcement.

## Worktree identity check (experiment 2026-11-24, git 2.56.1, throwaway repo)

- **D146** `active` 3. "Main checkout" is decided by `absolute-git-dir == common-dir`, never by a path prefix. A nested native worktree (`main/.claude/worktrees/x`) lives under the main path but is NOT the main checkout. The write fence resolves each target file's own toplevel and git-dir (`git -C <dirname(file)> rev-parse`).
- **D147** `active` 4. Hooks resolve the repo from the payload's `cwd` and the tool's target path, never from the hook process cwd (subagents and `cd` change it).
- **D149** `active` 6. A cwd inside `.git/` or outside any work tree means no repo: hooks allow, and commands exit 2 with a plain message.

## Plan rev 3 review (owner answers 2026-11-24; reports: local://plan3-review-{arch,reliability,simplicity}.md)

- **D197** `active` Self-protection minimum in v2.0.0: ask before any write to `~/.calmer/**`, the client hook settings, the Codex rules and the OMP config, and before edits to plugin hook files.
- **D198** `history` (superseded by D208) Un-activated repos: merge-class and push-to-default locks apply wherever the global layer sets them, even without init. Nothing else runs there.

## New init copy review (owner answers 2026-11-24; local://init-copy-v2-additions.md)

- **D208** `active` Un-activated repos (SUPERSEDES rev 3 review line): only the locks the user HIMSELF wrote in the global layer apply there. Built-in defaults never reach un-activated repos. Installing Calmer changes nothing until the user configures global or runs init in a repo.

## Plan rev 4 re-review (owner answers 2026-11-24; reports: local://plan4-review-{arch,simplicity,reliability}.md)

- **D214** `active` Vanished settings: once Calmer has been configured, a sentinel outside `~/.calmer` is written. If the sentinel exists and the settings are missing, the hook asks ("Calmer's settings vanished: run calmer doctor"). Protect the home dir itself and its parents against rm/mv/cp/ln/chmod/truncate/tee/sed -i/find -delete/rsync/redirects; ask on unresolvable variables, globs or cd. Client plugin disable/uninstall, `calmer install|uninstall`, and nested clients that bypass hooks always ask (Codex: deny).
- **D215** `active` `git pull`/`git merge`: non-creating forms (`--ff-only`, `--no-commit`, `--abort`) pass; everything else follows the commit answer.
- **D216** `active` Destructive row: always-ask only for removing a worktree itself. `reset --hard`/`clean` in the agent's own tree follow the commit/push locks; `rm -rf node_modules` passes. Other leases' trees and the main checkout stay fenced.

## Automation posture (owner answers 2026-11-25; report: local://automation-posture-report.md)

- **D236** `active` Always, in every posture, the agent never:
  - approves, or dismisses a review;
  - force-pushes, or uses `--no-verify`;
  - pushes an empty commit to retrigger CI.

## Plan rev 6 re-review (owner answers 2026-11-25; reports: local://plan6-review-{arch,reliability,simplicity}.md)

- **D240** `active` Apply every technical fix from the three round-3 reports:
  - always-deny matches unambiguous long-option prefixes, plus `-c core.hooksPath`, `-c remote.*.push=+`, `HUSKY=0`/`SKIP=`;
  - every PR-scoped write is classified under `pr` (update-branch under `push`); comment edit/delete is always-deny; unclassified writes ask;
  - the `pr round` digest covers repo, PR, head, thread state, reply bytes, reviewer set, run ids and steps, with a ~30 min TTL, binding to PR/repo/session, and read-back resume;
  - a neutral ChangeSnapshot with provider mapping, `threads[].author.kind`, `checks[].attempt`, `failureClass`, `pollState`;
  - `attention` is the single event producer; GO owns `planRerequests`; the registry is split (review.json / review-people.json); GO tests on FakeProvider;
  - typed `previews.touches[]`;
  - Q5.7/Q5.8 have `requires: change-host`;
  - heredoc and flag-value near misses;
  - doctor checks the sentinel and rewrites it;
  - wave 0 lists the client hook-disable switches and Codex `-c` overrides;
  - drop `review_wait_long` from the reason enum (a highlight), and merge `pending`/`in_progress` if no rule distinguishes them.
- **D241** `active` The four always-deny rows (approve/dismiss a review, force-push, `--no-verify`, empty commit) apply wherever Calmer is configured (a global file, any repo file or the sentinel), even in repos without init.
- **D243** `active` Any direct resolve of a review thread (raw API) is a fixed ask in every posture. `pr round` is the one smooth path.
- **D244** `active` Vanished settings: merge-class and pr rows DENY until `calmer doctor` is run; the other rows ask.
- **D245** `active` The lock matrix stays FULL (action × authority × client for every action; no factoring).

## Plan rev 7 re-review (owner answers 2026-11-25; reports: local://plan7-review-{arch,reliability,simplicity}.md)

- **D249** `active` Lock-lowering via Calmer's own CLI: `active: false` (e.g. `init --decline` in an activated repo) and any write that lowers a repo from activated to not-set-up is an authority change (preview → native confirm; Codex: a terminal instruction). While the vanished state holds, `init` and `config set` are a fixed ask (Codex deny) until the user runs `doctor` in a terminal.
- **D250** `active` `gh issue comment|edit|close|reopen|lock|unlock` is classified as `pr` when the number is a PR or cannot be resolved (one read, ≤ 10 s).

## Plan rev 8 full review (owner answers 2026-11-26; reports: local://plan8-review-{arch,reliability,simplicity}.md)

- **D271** `active` `git branch -D` of a leased branch: denied unless a `refs/calmer/pruned/*` pin of its tip exists; with a pin it passes.

## Plan rev 9 full review (owner answers 2026-11-26; reports: local://plan9-review-{arch,reliability,simplicity}.md)

- **D285** `active` Leased refs: one ref-write row (`update-ref`, `push . :b`, `branch -f/-m/-M`, `fetch +x:b`) that passes only when the old tip is pinned or is an ancestor of the new value; `refs/calmer/pruned/**` is protected; a branch with commits not on any remote counts as leased even after release.

## Plan rev 10 full review (owner answers 2026-11-27; reports: local://plan10-review-{arch,reliability,simplicity}.md)

- **D312** `active` B1 broken hook: option B. The first line of the hook is an inline minimal check, so with a broken launcher ordinary calls pass and locked/send-class calls are denied. OMP uses static imports and a two-stage handler. The self-install request gives the rollback as terminal commands.
- **D313** `history` (superseded by D547) `CALMER_GUARD=off` switches off the locks only. The secret hooks have their own `CALMER_SECRETS=off`, shown in every session banner and in `doctor`.

## Plan rev 11 full review (owner answers 2026-11-27; reports: local://plan11-review-{arch,reliability,simplicity}.md)

- **D318** `active` Apply every fix from the three reports:
  - arch N1 (`ctx.upstream`, its own optional port built by `bootstrap` for `github.com/ctxr-dev/calmer` whatever the repo's host; fixture: contribute from a no-origin repo), N2 (SC owns explicit files; each command's canary fixture lives with its own slice, found by name or `meta.canary`; the harness fails a command without one), N3/N4 (the launcher denies only via an exit-2 `calmer:`-prefixed message or the JSON deny; any other failure takes the fallback; `fallback.json` is generated by `gen/hook-wiring.mjs`);
  - reliability N1 (the wrapper; truncated-launcher, missing `prefilter.sh` and syntax-error cases), N2 (the fallback runs only for shell tools, normalized like the prefilter; rows marked `fallback: true|false` with a test; `doctor` lists the uncovered rows), N3 (OMP loads every data file and creates the worker at extension start; test: delete the plugin directory after load), N5 (the write guard denies only a mask token that is new compared with the file and `old_string`; a new file with one asks), N6 (noreply identity in the managed clone's local `.git/config`; the preview checks `%an %ae %cn %ce` and trailers and gives the amend command; the upstream owner/repo is excluded from private strings; the user name matches as a whole token of ≥ 6 characters), N7 (`machine` refuses an anchored hit with a `calmer:` error; the mode comes from `assets/registry/sinks.json` by file kind; integrity fields carry a schema flag; a byte-equal property test), N8 (a hook-output canary for expanded `$VAR` and `@file`; the reason for a direct token `curl` names `gh api`), N9 (`wx` create, then re-read), N10 (one "Calmer's hook is broken" notice per session where the client supports it);
  - simplifications: arch P1 (merge `waves.json` into `ownership.json`), P2; reliability 2 (case counts are generated by tests and printed, not written in the prose), 4 (one canary stamp per client); simplicity S1 (carrier merged into the contextual result, two reason texts), S3 (three copy frames, deny / ask / Codex, with slot sentences), S4 (settled open points move to the ledger as `plan-reading` rows at the conversion), S5 (the switch banner line only when a switch is off; test: empty banner on a default install), S6 (dataset v0 = the 11 core rules + the vendor-prefix rules; a wave-2 superset test), S8 (removing the `printed` stamp is a task of slice GO if wave-0 item 9 allows).

## Plan rev 12 full review (owner answers 2026-11-27; reports: local://plan12-review-{arch,reliability,simplicity}.md)

- **D326** `active` The PreToolUse shell prefilter is dropped: node runs on every call in configured repos, and the not-configured exit 0 stays (it supersedes the earlier "prefilter" design). The wrapper and the generated fallback stay.
- **D328** `active` The "hook is broken" notice is dropped; `doctor` and the deny reasons carry the signal.
- **D330** `active` Wave 0 budget: p95 ≤ 150 ms for the result hook on Claude Code; a miss goes to the owner.

## Plan rev 13 full review (owner answers 2026-11-27; reports: local://plan13-review-{arch,reliability,simplicity}.md)

- **D333** `active` A node-stage failure (node missing from the hook's PATH, too old, slower than the watchdog, crash, empty answer) takes the same fallback path as a broken launcher: a call matching the fallback list is denied in the client's `denyForm` with the broken-hook reason; every other call passes; `doctor` is red. The separate `node --version` check is dropped. Cases: node missing from PATH, a slow node, an old node.
- **D334** `active` Apply every other fix:
  - reliability M1 (at a cut, back off at least one overlap to a whitespace boundary; the PEM rule scans BEGIN..END up to 16 KB; tests for a token straddling the cut and an RSA-4096 PEM across a chunk boundary), M2 (stated limit "if the result hook itself fails, the result is shown as it is"; the `doctor` canary covers the result hook; an explicit PostToolUse timeout; only text parts are masked, the structure of `updatedToolOutput` kept), m1 (the cut notice suggests re-running with a filter such as `| tail -200`), m2 (in the broken state, `$'`, `\x`, `base64`, `eval` and `bash -c` in a shell call are deny triggers), S6 (one timing table in §6, referenced from §12a and §14);
  - arch N1 (`prefix` reads allowed prefixes from the base tip; a branch may only narrow its own ownership file; `openspec/ownership/**` incl. `_lists.json` joins `ownerMerge`; seed tests), N2 (the history is split into files of ≤ 300 lines under `docs/decisions/history/`; later references are repo paths), N3 (`ClientAdapter.denyForm: exit2|json|none`, frozen in wave 1 from the wave-0 fixtures; a DR drift-contract row in 3b), N4 (OMP stage 1 is the generated module `plugins/calmer/omp/stage1.generated.mjs`, statically imported, covered by the staleness test), N5 (the small-result tier-2 skip is recorded in wave 0 as a detection-rate trade-off for the owner and never applied on its own), P1 (each generator exports `outputs[]`; the `generated` list is derived, not kept).
- **D335** `active` The PreToolUse hook gets the same p95 ≤ 150 ms budget on Claude Code, and the sum per call (Pre plus Post) stays ≤ 300 ms. Wave 0 checks whether `Read`, `Grep` and `Glob` need any Pre rule; if not, the Claude matcher is narrowed to exclude them. Result masking stays on every result.

## Plan rev 14 full review (owner answers 2026-11-27; reports: local://plan14-review-{arch,reliability,simplicity}.md)

- **D340** `active` Apply every fix:
  - reliability F1 (an explicit line protocol from node to `sh`: `ALLOW`, `DENY <reason>` or `ASK <reason>`, then a terminator; `sh` decides on the last complete answer only, and the answer stands once the terminator is read even if node then hangs or crashes; the stamp runs after it and catches its own errors; cases: a deny then a crash in the stamp, a deny then a sleep past the watchdog, an empty variable from a failed node call);
  - F2 (a chunk overlap ≥ the longest rule span, 16 KB, or carry an open `-----BEGIN` to the next chunk; at a cut, back off to before any unmatched `-----BEGIN`; tests: an RSA-8192 PEM across a chunk boundary, a cut inside a 10 KB PEM);
  - F3 (the deadline is anchored at process start; above an input-size limit, about 24 MB and set from wave-0 item 15, the payload is not parsed and the model sees only "N MB too large to check; not shown"; a 60 MB case answers in under 5 s);
  - F4 (the watchdog's output goes to `/dev/null` and it is killed when node finishes; a real-launcher pipe test asserts a healthy call returns in under 1 s);
  - F5 (one best-effort line per exit 70 in `state/hook-failed.<client>`; `doctor` prints the count and the last time);
  - the result-hook canary (reliability S7 / simplicity 2): red when the newest `pre` stamp is more than 10 minutes newer than the newest `post` stamp; no session id, no second run, no `doctor` write;
  - arch m1 (a generated launcher exit table in `COMPATIBILITY.md`), m2 (a `wave0-probes` ownership file for `tests/fixtures/live/{api,clients,git}/` and the wave-0 tools, with the branches W0-A, W0-C, W0-G);
  - simplicity 1 (point 17 keeps only (a), (d), (e), (g), (h); the rest goes to history as bookkeeping), simplicity 6 (the history split writes an index file).
- **D341** `active` `Read`, `Grep` and `Glob` are excluded from the PreToolUse matcher if the client's matcher allows it; otherwise the catch-all stays.

## Plan rev 15 full review (owner answers 2026-11-27; reports: local://plan15-review-{arch,reliability,simplicity}.md)

- **D345** `active` Apply every fix:
  - reliability G1 (node's answer is exactly one JSON line, e.g. `{"d":"deny","r":"…"}`, then `END`, then nothing; the first and only answer counts; any other output is a node-stage failure; a mutant with `\nALLOW\nEND` inside a reason must still deny), G2 (wave-0 item 15 records each client's failed-call event — Claude `PostToolUseFailure` — its payload and whether it can replace the text; where it can, the same masking handler is wired to it), m1 (after answering, keep draining stdin to EOF; a wave-0 fixture per client for an early exit), m2 (one failure file per UTC day, `hook-failed.<client>.<date>`; the launcher only appends; `doctor` reads today and yesterday and deletes older files), m3 (stamps written atomically, temp file then rename; a corrupt stamp reads as absent; separate `pre` and `post` files), m4 (the wrapper keeps the payload in memory only, never in a temp file; wave 0 measures it);
  - arch n1 (the protocol tokens live in `core/launcher-exits.mjs`, and node's answer writer imports them), n2 (a `handoff` entry for `tests/tools/dev/omp-install.mjs` from the wave-0 owner to G4, with the owner after wave 0 named), reading 5 (`exit-table.md` is generated from the fixtures by `tests/tools/wave0/exit-table.mjs`; a wave-1 repo-rule test checks each `ClientAdapter.denyForm` and the `doctor` expectation against it; the file is on `ownerMerge`), P1 (three ordinary ownership files `w0-a`, `w0-c`, `w0-g` replace `wave0-probes.json` and its `branches` map).
- **D346** `active` (amended by D751: the node-stage watchdog and every timeout figure follow the ceilings of D751) Canary stamps are written by the `sh` launcher right after it reads `END`: small one-number files written atomically. The `pre` stamp is written only for an `ALLOW` answer, and a `calmer doctor` call writes its own separate stamp instead of `pre` (replaces `preBefore`). The node stamp window and the 30 s throttle are dropped; the node-stage watchdog becomes 5 s.

## Plan rev 16 full review (owner answers 2026-11-27; reports: local://plan16-review-{arch,reliability,simplicity}.md)

- **D349** `active` Apply every fix:
  - reliability R1 (the launcher prints only with `printf '%s\n'`, never `echo`; a launcher test runs under `dash`, `bash` and macOS `sh` with reasons holding `\n`, `\c`, `\\`, `%` and `\u001b`), R2 (node's answer writer `\u`-escapes everything outside printable ASCII; the reason has a length cap; the hook-output canary also seeds C1 bytes and a token-shaped branch name), R3 (drop the "text after END" failure case), R4 (PreToolUse gets a deadline anchored at process start of about 3 s and the same input-size limit; an input above it is not parsed; a 60 MB MCP-body fixture must be asked or denied, never allowed), R5 (the doctor stamp only for a command that is exactly `calmer doctor [flags]`, no chaining; the canary is stated as a liveness hint, not authentication), R6 (node writes the block record before printing the answer; a test that every denied send leaves its record), R7 (the watchdog kill checks the pid is still its own `sleep`);
  - arch M1 (drop the `omp-install.mjs` handoff: `w0-c` owns `tests/tools/dev/omp-install.mjs` and `tests/dev/omp-install*.mjs` for good; G4 lists its dev tools by explicit file; later fixes go through Main's integration branches), m2 (one stamp and failure-file case fixture run against both `launcher.sh` and the OMP extension);
  - simplicity (the launcher deletes failure files older than yesterday when it opens a new day's file, so `doctor` is read-only; `sh` matches the answer line by prefix only, no field decoding, stated in §6).
- **D350** `active` An oversize PreToolUse input gets `ask` (Codex: `deny`) with "too large to check" for write and send-class tools; other tools pass.
- **D351** `active` Reasons are a rule id plus Calmer's own fixed wording only. No command fragment, path, branch name or token is ever echoed in a reason.

## Plan rev 17 full review (owner answers 2026-11-28; reports: local://plan17-review-{arch,reliability,simplicity}.md)

- **D355** `active` A hung node during a write tool is a stated limit: the fallback judges shell calls only, so `Edit` passes, in line with "a broken hook never locks ordinary work". Stated in §6 and `doctor`.
- **D356** `active` Also apply:
  - arch P1 (one `clients/launcher.sh` with `--client <id>`), n1 (an EV G1 criterion: after a deny, the agent's final reply contains the exact blocked command and the fixed line), n2 (slot hygiene: PR and line numbers validated as bounded integers; dataset rule labels escaped and capped; one test per slot type), n3 (rename `core/launcher-exits.mjs` to `core/launcher-contract.mjs`), a separate fixed phrase "too slow to check" for a late judgement;
  - reliability S3 (README: Codex has no yes-path for a write above the input-size limit; name the terminal route), S4 (a failed block-record write keeps the deny, drops the `secrets allow <id>` line in favour of `calmer doctor`, and logs to the day's failure file; a read-only-state test; written without fsync, inside the deadline), S5 (the deadline applies once, and a late answer is always node's own structured `ask`, never the broken-hook path), the 4 KB name search goes if wave 0 shows the tool name is in each client's event header;
  - simplicity (`REASON_MAX` = 400 characters with a test; an open point is at most 600 characters, and longer means a requirement that goes into §6 or the relevant section).

## Plan rev 19 full review (owner answers 2026-11-28; reports: local://plan19-review-{arch,reliability,simplicity}.md)

- **D371** `active` The remote-ref fixed-ask row widens to cover:
  - `git fetch`, `git pull` and `git push` with a refspec destination under `refs/remotes/` (including `.` as the remote);
  - `git config remote.*`;
  - `git remote rename` and `git remote remove`;
  - Edit/Write to `<gitdir>/refs/remotes/**`, `packed-refs` and `config`.
  Near misses: `git fetch` and `git pull` with no refspec. §12a states that the range trusts local remote-tracking refs, and the residual is covered by GitHub push protection and `secrets scan`.

## Plan rev 20 full review (owner answers 2026-11-28; reports: local://plan20-review-{arch,reliability,simplicity}.md)

- **D384** `active` The widened remote-ref row stays.
  - Its command forms live in one data file, and the near-miss cases are generated from it.
  - §12a states that further routes are a limit and that no more forms are added in v2.0.0.

## Gate 1 (security review of the plan, rev 29) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-{locks,secrets,outbound,supply,security-scan-report}.md)

- **D446** `active` One simple command:
  - A tool call that contains a locked, push or send segment must be one simple command. Any `&&`, `;`, `||`, `|`, newline, `if`/`then`, `( )`, `{ }`, `for`/`while`, `&` or a subshell in the same call is denied with the fixed reason "run this as its own call".
  - This closes S1 and S4, and part of L3. The tokenizer does not parse shell grammar.
- **D451** `active` Every other finding is fixed with the reviewer's simplest recommended form, preferring data in existing mechanisms, each with a test. This includes:
  - L1: the resolved node path is recorded in the Calmer home, and `doctor` is red on a PATH mismatch.
  - L2: the CLI exemption applies only by realpath under the launching plugin root.
  - L3–L16:
    - an unknown first word runs the pattern rows over the remaining tokens;
    - `gh` aliases and extensions are resolved;
    - every spelling of `core.hooksPath` and `include.path` is caught;
    - the protected paths widen to the plugin code, plugin registries and blocklists, shell startup files, and `refs/**` as files;
    - `CALMER_HOME` is pinned and shown;
    - `NODE_OPTIONS` and similar launch variables are cleared by the launcher;
    - an unreadable write body keeps `never`;
    - the authority gate covers every config write;
    - OMP judges every tool;
    - the lifecycle row covers install and update;
    - the dev-script rows are matched by effect;
    - a Codex tool-list drift row is added.
  - Contribute:
    - `send` runs the push range and scan over exactly what it pushes, with `assertSendable`, private strings and identity checked per commit, and plain pushes from the managed clone are denied;
    - the preview shows the full diff and every message;
    - title, body, branch and commit list are digest inputs;
    - private strings include the logins, hosts and keys from config;
    - commit signing is checked;
    - on Codex `send --apply` needs the terminal path.
  - Secrets:
    - every string value of a tool result is masked, structure kept, and unknown shapes are masked and recorded;
    - wave 0 tests every built-in tool;
    - stdin carriers, files written by an earlier segment and non-regular operands are unresolved carriers;
    - `gh gist create` and `gh release upload` file operands are sends;
    - a URL change invalidates the tracking-ref trust;
    - submodule and LFS pointer pushes are denied or scanned;
    - UTF-16 and nested encodings are decoded for the exact layer;
    - a lone PEM marker is a hit;
    - replace refs are refused in the scan;
    - a too-large or late send is a deny;
    - cleared records bind the range base and the release.
  - The rest of the supply and outbound findings:
    - client-obeys-deny is re-proven on the user's machine after an update (the canary deny probe);
    - the Codex rules use a version-independent path;
    - dev-tool dependency trees are locked;
    - OMP never starts with no guard;
    - pattern sources are pinned by commit;
    - HTML named entities and autolinks are refused in the reply grammar;
    - ticket text never becomes trusted acceptance commands;
    - one injection never becomes permanent session context;
    - a preview id is bound to its content.

## Gate 1 second pass (rev 30) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-pass2-{locks,secrets,outbound,supply}.md)

- **D455** `active` Locks:
  - N1 (critical): the CLI realpath exemption is refused when the call carries a `NODE_*`, `LD_PRELOAD` or `DYLD_*` word, or any node flag before the script other than `--no-warnings`. It reuses the clear list in `core/launcher-contract.mjs`.
  - N2: an unknown-first-word hit returns the hit row's own decision (deny stays deny).
  - N3: the `git` and `gh` realpaths are recorded beside `state/node-path` and used by `core/exec.mjs`; `doctor` is red on a mismatch.
  - N4: a variable as the command word asks. A script-file operand of `sh`, `bash`, `zsh` or an interpreter is read as argument text under the 1 MB regular-file rule. A script built in pieces stays a stated limit next to "scripts hide commands", and the real barrier is the agent token.
  - N5: the hook writes `state/deny-proved.<client>` with the version when it denies the probe. `doctor` is yellow for a running client version with no proof.

## Gate 1 third pass (rev 31) (owner answers 2026-11-29)

- **D461** `active` Lock posture (binding, supersedes any wording that implies the hook is a barrier against a hostile agent):
  - Command-text locks are a guard rail, not a wall. The hook catches the ordinary forms and the known wrappers: direct `gh pr merge`, `--force`, `--no-verify`, the always-deny rows, and so on.
  - The real barrier against a determined or injected agent is server-side: an agent token with no merge, admin or default-branch write, plus repository rulesets. With the `scoped` card the agent's token may merge, and rulesets still require a PR and the checks on the default branch and the tags.
  - From now on, findings that only find another way to hide a command from the shell-text guard are not fixed by more tokenizer rules. They are written up as a stated limit in the README and in `doctor`.
- **D462** `active` Fixed now:
  - P3-L1 (critical): the files that `state/node-path` and `state/tool-paths` name are loaded into the protected paths at hook start, so `cp`, `mv` and `ln` over them ask. A missing record is written only when `clientAncestor()` is false.
  - P3-L2 and P3-L3, by one rule:
    - only single-quoted text and `$'…'` are blanked;
    - inside double quotes, `$(`, the backtick and `${` stay live;
    - any word of a `git`, `gh` or `calmer` call that holds an unquoted `$`, backtick, `\`, glob or brace character gets the strictest row of that verb (deny for push, commit and review; the configured lock for merge).
  - P3-L4 is a stated limit: a file that a program runs other than as the operand of `sh`, `bash`, `zsh`, `node`, `python`, `ruby` or `perl` can hide a command (`./x`, `. x`, a pipe into a shell, `BASH_ENV`, a git hook). Copy item (51) is reworded to say so.
  - P3-L5: `deny-proved` is written only for the bare `calmer probe` form, and the result hook writes `deny-ignored` when it sees a result for a call the hook denied.
  - P3-L6: the `admin` class applies in repositories that are not set up as well.
  - P3-L7: an agent call that approves a pending deployment, or deletes or switches off a ruleset or a branch protection, is an always-deny row on every client. Other repo-admin writes ask. This supersedes the second-pass "ask" for those forms.
  - T1: after alias resolution, a `git` verb outside the known list asks, with the reason of copy item 48 in the Calmer repo. Cases: `git apply /tmp/p` asks, `git status` passes, and `./g apply` gives the same answer.
  - T2: the `check:outside` leg runs with `--tmpfs /tmp:rw,nosuid,size=256m`, `--pids-limit` and `--memory`. A leg that cannot run is reported "not checked" and never run on the host. C181 gains a fork test that writes a temp file.
  - T3: the OMP pin is proved by comparing the installed plugin root with the tag's per-file sha256 set, and the OMP catalog cache joins the protected paths.
  - T4: the fallback generator includes the words of the fixed-ask rows (outside code, `admin`), and the stated broken-state limit says which rows survive.
  - P3-O1: a resolved gate thread is green only with a bot review on the current head that has no unresolved top-severity finding.
  - P3-O2: a thread whose author's permission cannot be read is `unavailable`, which gives the user the turn.
  - P3-O3: `pr read --threads` also prints review summary bodies and PR-level comments through the wrapper, and the repo rule also bans raw `gh pr view --json comments|reviews` and `gh api …/comments` in the skill.
  - P3-O4: the contribute deny also keys on the push-URL identity in `state/scan/remotes/<repo-id>.json`.
  - P3-O5: copy item (35) names the stored preview path.
  - P3-O6: a reviewer entry without a node id is a `doctor` red and the reviewer is `unavailable`, and init and migrate name the step that resolves the id.

## Gate 1 fourth pass (rev 32) (owner answers 2026-11-30)

- **D466** `active` Locks (each finding fails the posture test, so each is fixed):
  - P4-L1: the `"$X"` exemption covers operands only. When the verb has a locked or always-deny row, any `"$X"` word in the call takes that row's decision, and a `"$X"` in the verb position is unreadable.
  - P4-L2: an interpreter's argument text (`node -e`, `python -c`, `ruby -e`, `perl -e` and the like) that names a protected path asks, and is denied on Codex. It uses the existing matcher in `protected.mjs`. A path name hidden from that matcher is a stated limit.
  - P4-L3: before the grouping scan, blank the values of `-m`, `--message`, `-b`, `--body`, `-t`, `--title`, `-F` and `--body-file`, unless the value holds `$(`, a backtick or `${`. C103 l.261 holds again.

## Gate 1 fifth pass (rev 33) (owner answers 2026-11-30)

- **D472** `active` Fixes:
  - V1 (high): the owner's admin login is out of the agent's reach in the Calmer repo.
    - `e2e:live` uses the agent's fine-grained token, which also lists `ctxr-dev/calmer-e2e-sandbox`.
    - In this repo's agent sessions, the agent uses its own fine-grained token through `GH_CONFIG_DIR`. By the owner's decision of 2026-12-03 the default `gh` config and the keychain of this OS user may keep the owner's admin login for other projects, so the owner does not run `gh auth logout`. That login is a stated limit and not a refusal: an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches it. `GH_TOKEN` and `GITHUB_TOKEN` are unset.
    - `bootstrap:check` repeats the token-class read with `GH_CONFIG_DIR` unset. The read of the agent's own token fails on a classic or login token, or on one that passes the Administration-only call; the repeated read prints one warning that states the limit and does not fail. Add that case to C219.
    - If an admin login stays on the machine, copy item (63) always shows in this repo.
    - Token conditions:
      - the token has no Actions, Secrets or Variables permission;
      - the sandbox holds no environment, secret or trusted publisher;
      - the owner dispatches `publish.yml` in the browser, next to the approval;
      - Deployments is never added.
  - P5-L1 (high): the `protected.mjs` matcher also runs over the file operand that §6:211 reads. C212 gains file-operand legs, and the §6:211 limit wording is corrected.
  - P5-L2 (high): add `GIT_CONFIG_PARAMETERS` to the git environment spellings data, and add a leg to C91.
  - P5-O1 (high): the outbound send scan also runs the contribute private-strings check on any text whose target repository is the upstream of a `contrib/<id>` record. That covers `-F`, `--body-file` and `@file` bodies. A hit denies with the kind and the place. The l.332 limit is added to copy item (51). One case: `gh issue comment` and `gh pr comment -F` to the upstream with a seeded private repository name are both denied.
  - P5-L3 (medium): a `gh api graphql` call whose `query` field cannot be read is denied.
  - V2 (medium): the `main` ruleset has no required status checks, and C184 and §18 step 3 change to match. The stated limits say what holds against the agent: a pull request is required, and force-push and deletion are blocked. The local gate stays in `npm run merge` and pre-push. Wave-0 item 11 merges one sandbox pull request under the ruleset.
  - P5-O2 (low): one clause in the l.331 limit and in copy item (51): "a bot that reviews only the new commits may not look at an old finding again".
