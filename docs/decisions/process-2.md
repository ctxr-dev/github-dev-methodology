# Decisions: process (part 2 of 2)

## Plan rev 24 full review (owner answers 2026-11-28; reports: local://plan24-review-{arch,reliability,simplicity}.md)

- **D415** `history` (superseded by D568) Next: plan rev 25 → a full round of the three reviewers → Gate 1.

## Plan rev 25 full review (owner answers 2026-11-28; reports: local://plan25-review-{arch,reliability,simplicity}.md)

- **D422** `history` (superseded by D568) Next: plan rev 26 → a full round of the three reviewers → Gate 1.

## Owner priorities (2026-11-28, binding for every later round)

- **D423** `active` Calmer is judged on four properties, in this order of weight when they conflict:
  1. Security.
  2. Simplicity.
  3. Long-term support: easy to maintain, upgrade and hand over for years. This covers stable seams, data-driven rules, few moving parts, clear ownership, upgrade and migration paths, and no hidden coupling to client or tool versions.
  4. An elegant and strong architecture: one way to do each thing, small cohesive modules, clean contracts.
- **D424** `active` Every review round scores the plan against all four and proposes changes that raise one without lowering another. A mechanism that adds security but costs simplicity or long-term support must name a simpler equal option, or say why none exists.

## Plan rev 26 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan26-review-{arch,reliability,simplicity}.md)

- **D430** `active` `.github/workflows/ci.yml` and its "same scripts as the matrix" assertion are deleted in the wave −1 PR. This supersedes "ci.yml becomes workflow_dispatch only". `release.yml` and `publish.yml` stay.
- **D431** `active` The `fingerprint` guard and the base digests in receipts are dropped if the OpenSpec #1387 reproduction, run with `disjoint` on during the conversion, shows that `disjoint` already blocks it; otherwise the guard stays.
- **D435** `history` (superseded by D568) Next: plan rev 27 → a full round of the three reviewers under the four priorities → Gate 1.

## Plan rev 27 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan27-review-{arch,reliability,simplicity}.md)

- **D439** `active` Simplifications:
  - A provenance strip runs before Gate 1. A throwaway script moves the review-round parentheticals, finding tags, retirement notes and the extra `Implements:` entries out of the plan to history §R, and a test checks every removed sentence is there. Rule: a revision adds provenance to history, never to the plan, and the header is one status paragraph.
  - One command `calmer cleanup [--only worktrees|state]` replaces `worktrees prune` and `worktrees gc-state`.
  - The foreign worktree table holds only the three clients' roots plus the user list `worktrees.foreign_roots`.
  - `doctor --reset-ratelimit` is removed; the state file goes through `calmer cleanup --only state`.
- **D441** `history` (superseded by D568) Next: plan rev 28 → a full round of the three reviewers under the four priorities → Gate 1.

## Plan rev 28 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan28-review-{arch,reliability,simplicity}.md)

- **D443** `active` Simplifications:
  - The header score table, the quoted decision names in the body and the reading pointers not needed for meaning move to history by the strip script and its test. The header keeps the status paragraph and the Design priorities.
  - `calmer secrets scan` keeps only the `<id>` form. The no-argument form and its 4-step push-remote chain and tests are removed.
  - The emulated Linux amd64 leg is removed from `check:matrix`. macOS arm64 and Linux arm64 on three Node versions remain.
  - `worktrees.foreign_roots` is removed (supersedes rev 27). A git-registered worktree without a Calmer lease is foreign wherever it is, and unregistered directories are looked for only under the three clients' roots.
  - `config validate` and `config features` are removed: `doctor` reports an invalid config and `explain` shows effective values.
  - `calmer install/uninstall <client>` is removed with `installPlan()`, its preview kind and residue tests. The README lists each client's own install and uninstall commands, and `init` writes the Codex rules file. The v1 uninstall at release stays a manual, snapshot-checked agent step.
  - Only the loader's digest covers data in `scanEpoch`. The tree digest covers `core/secrets/**` only (supersedes rev 24 and 25).
- **D444** `history` (superseded by D568) Next: plan rev 29 → Gate 1 (security review of the plan) without another reading round.

## Gate 1 (security review of the plan, rev 29) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-{locks,secrets,outbound,supply,security-scan-report}.md)

- **D445** `history` (superseded by D568) Result: all four areas failed. Totals: 4 critical (L1, L2, SC-1, S1), 23 high, about 25 medium and low. The architecture is unchanged; the fixes are data and rules inside existing mechanisms.
- **D453** `history` (superseded by D568) Next: plan rev 30, then a second Gate 1 pass by the same four reviewers over their findings and the changed sections.

## Gate 1 second pass (rev 30) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-pass2-{locks,secrets,outbound,supply}.md)

- **D454** `history` (superseded by D568) Result: secret masking passed; locks, outbound and supply failed. There are 25 new findings, 1 critical and 6 high, nearly all in the mechanisms that rev 30 introduced. Every one of them is fixed inside an existing mechanism.
- **D456** `active` Supply:
  - N1: one command, `npm run check:outside -- <pr>`, run from the base-tip copy. In a repo holding `openspec/pin.json`, `gh pr checkout` and a fetch, checkout, switch or `worktree add` of `refs/pull/*` or `FETCH_HEAD` are fixed asks.
  - N2: the container gets no host mount at all. The archive goes in on stdin and the results come out on stdout, labelled as produced by the PR's own code. A `docker inspect` test checks that there are no mounts and that `NetworkMode` is `none`. A fork-head run never writes an evidence record.
  - N3: a fixed always-ask class covers repo-admin writes (rulesets, branch protection, environments, `pending_deployments`, repo settings). The generator refuses `other` for names containing `Ruleset`, `Protection`, `Environment`, `Deployment` or `Repository`. The release step requires `enforcement: active`, no bypass actors and `current_user_can_bypass: never`. Owner step 3 says to approve the `npm` deployment only in the browser and to answer no to any agent call that approves a deployment.
  - N4: `doctor` reads Calmer's entry in the catalog at `catalogPath` and is red unless `source.ref` is `v<installed version>`.
  - N5: `merge` uses `git diff --name-only -z --no-renames`, with the case of a rename out of `.github/workflows/`.
  - SC-11: one install path for dev tools, `npm ci --ignore-scripts` into `<state>/tools/<tool>/`; binaries are taken only from there, and the lock folders join `ownerMerge`.
- **D459** `history` (superseded by D568) Next: plan rev 31, then a third Gate 1 pass by the locks, outbound and supply reviewers over the new findings and the changed sections. Secret masking has passed.

## Gate 1 third pass (rev 31) (owner answers 2026-11-29)

- **D460** `history` (superseded by D568) Result: all three areas (locks, outbound, supply) failed. Most second-pass findings are closed, and there are 17 new ones: 1 critical (P3-L1) and 5 high (P3-L2, L3, L4, O1, O2, T1).
- **D464** `history` (superseded by D568) Next: plan rev 32, then a full fourth Gate 1 pass by the three reviewers (locks, outbound, supply). The reviewers judge findings against the lock posture above: a new way to hide a command from the text guard is a stated-limit item, not a fail, unless the stated limits omit it.

## Gate 1 fourth pass (rev 32) (owner answers 2026-11-30)

- **D465** `history` (superseded by D568) Result: all three areas failed. Every third-pass finding is closed except P3-O1, which is partial and continues as P4-O1.
- **D468** `active` Supply:
  - U1: in the Calmer repo (the one that holds `openspec/pin.json`):
    - The agent's `gh` uses a separate fine-grained token (`GH_CONFIG_DIR`) limited to `ctxr-dev/calmer`. It has Contents and Pull requests write, and no Administration, Environments, Deployments or Workflows permission.
    - Owner steps: the rename (§15 step 3), the admin check and the sandbox repo creation (wave-0 row 1), and the npm deployment approval in the browser.
    - `bootstrap:check` there fails unless the token is fine-grained and one Administration-only call is refused.
    - l.760 is fixed to the l.519 wording, and the token step moves before wave-0 row 1.
    - Wave-0 token item l.605 records four results:
      - (a) the ruleset DELETE is refused;
      - (b) the `pending_deployments` POST is refused;
      - (c) the ruleset reads used by the release step and `doctor` succeed;
      - (d) a new `v*` tag push and `gh release create --verify-tag` succeed.
    - If (c) fails, that check is an owner step. If (a) or (b) succeeds, l.757, the README and `doctor` state that in this repo the rulesets and the npm review are no barrier against the agent.
  - Container: `--pids-limit 256` and `--memory 2g` are starting values. Add `--memory-swap 2g`, `-e HOME=/tmp`, `-w /tmp/<dir>` and a pinned `--test-concurrency`. Final values are set from the `pids.peak` and `memory.peak` measured in wave 0, with 2x headroom.
- **D469** `active` Watch item: P3-L-watch. If wave-0 item 9 finds a client switch that turns hooks off without a command the guard can see, Gate 1 locks reopens.
- **D470** `history` (superseded by D568) Next: rev 33, then a full fifth pass by the three reviewers.

## Gate 1 fifth pass (rev 33) (owner answers 2026-11-30)

- **D471** `history` (superseded by D568) Result: all three areas failed, with 7 new findings, 4 of them high. Status of the fourth-pass findings:
  - closed: P4-L1, P4-L3, P4-O1 to P4-O8 and P4-U2;
  - partial: U1 continues as V1, and P4-L2 continues as P5-L1.
- **D473** `history` (superseded by D568) Next: rev 34, then a full sixth pass.

## Autonomous review loop (owner instruction 2026-11-30, binding)

- **D474** `history` (superseded by D568) The owner no longer approves individual review rounds. The orchestrator runs review → fix revision → review in a cycle, and decides each finding itself. It applies the owner's standing goals: the priorities (security, simplicity, long-term support, architecture), the lock posture, and the recommended option, which is the simplest one of equal security.
- **D475** `history` (superseded by D570) Once two consecutive passes are clean, implementation starts, beginning with wave −1 (the OpenSpec conversion), then waves 0–5, Gate 2 and the release. This replaces the separate final-approval form. The pending copy items are settled by the same standing goals (plain language, honest limits).
- **D476** `history` (superseded by D568) A clean pass means that all three Gate 1 areas (locks, outbound, supply) report "pass" and none reports a critical, high or medium finding. Low findings are fixed in the next revision and do not break "clean".
- **D477** `history` (superseded by D568) Each orchestrator decision is recorded in this file, under a section per pass, with the option chosen and the reason.

## Gate 1 sixth pass (rev 34) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D478** `history` (superseded by D568) Result: outbound passed, with one medium finding (P6-O1). Supply failed on one medium (W1). Locks failed on three high and two medium findings. The pass is not clean.
- **D481** `active` Supply:
  - W1: owner step 1d adds "no other `gh` settings folder, `~/.netrc`, `~/.git-credentials` or project `.env` holds a github.com admin credential while the agent works here". The README's stated limits say the guarantee reaches the default folder, the keychain and the environment, and no further (amended by D746: the default folder and the keychain are a warned, accepted limit, not a protected one). In the Calmer repo `doctor` makes the live second read instead of reading the wave-0 fixture. Add that leg to C221.
  - Refinements accepted:
    - (1) the README token section lists Actions write for the rerun step;
    - (2) wave-0 item 11 reads the sandbox ruleset and compares its three rules before the merge.
  - Refinement declined: one required approval on `main`. The owner authorized the agent to merge, so a required approval would stop the agent's own merges. This is stated in the limits: "a pull request is required" does not stop an agent that holds merge.
- **D482** `history` (superseded by D568) Next: rev 35, then the seventh pass.

## Gate 1 seventh pass (rev 35) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D483** `history` (superseded by D568) Result: supply passed with no findings. Outbound passed with two low findings (P7-O1, P7-O2). Locks failed with one high (P7-L1), one medium (P7-L2) and one low (P7-L3). The pass is not clean, so the clean-pass count stays at 0 of 2.
- **D488** `active` Supply notes, accepted:
  - The declined required approval goes into the accepted-risk list of §18 step 0. So do the other orchestrator-decided items that change a barrier: the V2 "no required checks" decision and the copy items settled by the standing goals.
  - The limit sentence names the owner-merge list, and says those paths are protected only by `npm run merge` and the hook on this machine, not on the server.
- **D489** `history` (superseded by D574) Housekeeping:
  - Move the plan text from per-round owner approval to the autonomous loop: the status paragraph, §14 gate 1, §18 step 0 and the pending inputs. §18 step 0 stays the owner's one confirmation of the accepted risks, and it happens before release, not before implementation.
  - Add `assets/guard/readers.json` to the §3 file tree.
- **D490** `history` (superseded by D568) Next: rev 36, then the eighth pass.
- **D494** `history` (superseded by D568) Process note for pass 8. Each new guard added in rounds 6 and 7 carried one gap of its own, so pass 8 reviews the newest rules first: §6:199, §6:229 and §6:231.

## Gate 1 eighth pass (rev 36) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D495** `active` Supply passed. Its one low finding, X1, is fixed as the reviewer proposed, which keeps C100. `dev:bootstrap` is an owner step run in a terminal after merges into `feat/v2`. `npm run merge` prints that command when the client-ancestor refusal fires, and so does the stale-copy message of `bootstrap:check`. The same change covers l.485, l.532 and l.517, the wave exit check. Add a C100 leg: `npm run merge` under a fixture client ancestor merges, prints the terminal command, and writes nothing to `<state>/bootstrap/`.
- **D500** `history` (superseded by D568) Next: rev 37, then the ninth pass.
- **D506** `history` (superseded by D568) The locks reviewer reports no further open items on the rev-37 decisions.

## Gate 1 ninth pass (rev 37) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D514** `history` (superseded by D574) Supply passed with lows only. All three lows are fixed in rev 38:
  - X1 remainder: change l.487 to "it prints `npm run dev:bootstrap` for the owner's terminal (§18 step 1e)".
  - `dev:omp` (the decision was not yet applied):
    - l.543 and l.519 say that the owner runs `npm run dev:omp` (and `-- --remove`) in a terminal when the agent asks;
    - the refusal prints that command;
    - §18 step 1e covers both scripts;
    - add a C100 leg: `npm run dev:omp` under a fixture client ancestor prints the command and installs nothing.
  - Y1: step 1d and the README token section say to set `GH_CONFIG_DIR` in the environment that starts the client (`~/.zshenv`, or `GH_CONFIG_DIR=<dir> claude`), and never in front of a command. Add a C219 leg: with the variable only in the launch environment, `npm run merge` and `git push` pass.
- **D516** `history` (superseded by D568) Coverage: Gate1Locks ran out of request budget. It did not cover the §6 rows before l.170 and l.184–200, the Launcher bullets, the Codex rules and fallback list, the case lines l.260–266, §7, §8, §11, §12a, §13–§15, or the appendix beyond copy items (51) and (65). Pass 10 adds a fresh locks reviewer for exactly these sections, so that the area is covered in full.
- **D518** `history` (superseded by D568) Next: rev 38, then pass 10. Pass 10 uses a FRESH locks reviewer that covers the full locks area, starting with the sections Gate1Locks left unreviewed.

## Gate 1 tenth pass (rev 38) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D519** `history` (superseded by D568) Outbound passed with no findings. Supply passed with no findings.
- **D522** `history` (superseded by D568) P10-S1, the supply low, is applied too.
- **D523** `history` (superseded by D568) Coverage: Gate1Locks2 did not cover §9, §10 beyond the `clients.json` rows, the secrets detail of §D4 and §D5, or the copy items outside the lock reasons. Pass 11 asks Gate1Locks2 to cover them.
- **D524** `history` (superseded by D568) Next: rev 39, then pass 11.

## Gate 1 eleventh pass (rev 39b) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D528** `active` Supply passed. P10-S1 is closed. Its low finding Z1 is accepted: `tests/tools/gate/record.mjs` gains `--release`, which writes `evidence/release.json` into the repository from the verified record, so the agent types `npm run record -- --release` and no home path appears in the call. §15 step 2 names that command. Add one leg to C139: the command writes the file and asks nothing.
- **D531** `history` (superseded by D568) Next: rev 40 (with Z1, P11-O1, P11-O2 and these), then pass 12. Coverage still to be done: §D5 beyond its switch and matrix rows. Gate1Locks2 covers it in pass 12.

## Gate 1 twelfth pass (rev 40) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D535** `active` Supply passed. Z1 is closed. Its medium finding AA1 is accepted with the X1 pattern, so pass 12 is not clean regardless of the other areas.
  - `e2e:clients` and `evals` call `clientAncestor()` first. Under a client they refuse, print the command for the owner's terminal and exit 3.
  - §15 step 1, the wave 3a to 3b eval pass and §18 step 1e say that the owner runs both in a terminal. `record.mjs` still writes their sections.
  - Add a C100 leg: both commands under a fixture client ancestor print the command, start no client and write no section.
  - Copy item (71) states the reason: a gate run that a client starts is itself a nested client.
  - Rejected: having the harness detach its clients through the stated bypass. That needs a double fork, which is more code, and it would make Calmer's own harness rely on the limit.
- **D537** `history` (superseded by D568) All P11 locks items are closed. Locks coverage is now complete.
- **D539** `history` (superseded by D568) Pass 12 result: supply passed with one medium (AA1), outbound passed with one medium (P12-O1), and locks failed with one high (P12-L1). The pass is not clean, and the count stays at 0 of 2.
- **D540** `history` (superseded by D568) Next: rev 41, then pass 13. Rev 41 also exempts `./x` and `../x` from the CDPATH ask (rev-40 open point 3).

## Gate 1 thirteenth pass (rev 41a) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D545** `active` Supply passed. AA1 is closed. The pass is still not clean, because of a medium finding, BB1. Accepted findings:
  - BB1: when the records are missing, `dev:bootstrap` (which always runs first, §18 step 1e) runs the first-record test of `init` and `doctor`: the fixed `/bin/ps`, then `/usr/bin/ps`. If that test finds no client, it writes the missing entries of `state/node-path` and `state/tool-paths` by the same rule, and replaces none. Add one C192 leg: with no record, in a plain terminal, `dev:bootstrap` writes both; under a stub client ancestor with a planted `~/bin/ps` first on PATH, it writes nothing and refuses.
  - BB2: `doctor` shows a red line when `ps` is missing. The README states that Calmer needs `ps`. The matrix checks for `ps` the same way it checks the other tools.
  - Supply's out-of-scope note: the nested-clients row also matches `HOME=` and `XDG_CONFIG_HOME=` in front of a client, because Claude otherwise reads `~/.claude`. Wave-0 item 9 records each client's home resolution.
- **D546** `history` (superseded by D568) Locks failed with two high findings (P13-L1 and P13-L2), two medium (P13-L3 and P13-L4) and one low (P13-L5). The pass is not clean, so the count stays at 0 of 2.
- **D551** `history` (superseded by D568) Next: rev 42 (P13-O1, BB1, BB2, the supply note, this design decision and P13-L3 to L5), then pass 14.

## Gate 1 fourteenth pass (rev 42a) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D556** `active` Supply failed on one high finding, CC1, which is accepted. BB1, BB2 and the `HOME=` note are closed.
  - §18 step 1e: right after the first `dev:bootstrap`, the owner runs `npm run dev:calmer -- init` once in a terminal. While no sentinel exists, `dev:bootstrap` uses the default `~/.calmer`.
  - `dev:omp` refuses with copy item (77) while `~/.calmer.configured` is missing, so v1 never leaves OMP before v2 has a home. Add one C100 leg.
  - §18 1b, §14 and step 7 say that the agent's later `init` in the two consumers sets only their repository layers.
  - Copy item (77) and the rollback name `npm run dev:calmer -- <command>` in the dev flow, and `calmer <command>` for users.
  - Supply's outside note duplicates P14-L2, which is already fixed.
- **D557** `history` (superseded by D568) Pass 14 result: locks failed with one high (P14-L1); supply failed with one high (CC1); outbound passed with one medium (P14-O1, the same as P14-L2) and one low. The pass is not clean, and the count stays at 0 of 2.
- **D558** `history` (superseded by D568) Next: rev 43, then pass 15.

## Gate 1 fifteenth pass (rev 43) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D563** `history` (superseded by D568) Pass 15 result:
  - locks failed with one high (P15-L1);
  - supply passed with one medium (DD1);
  - outbound passed with two lows.
  The pass is not clean, and the count stays at 0 of 2.
- **D564** `history` (superseded by D568) Next: rev 44, then pass 16. Pass 16 uses a FRESH outbound reviewer, because Gate1Outbound is near its request limit.

## Owner reminder (2026-11-30, binding): no overengineering, no overcomplication

- **D565** `active` Every fix takes the smallest change that closes the finding. When a finding needs a new mechanism, first ask whether a stated limit plus the server-side barrier is enough under the lock posture. If it is, state the limit instead.
- **D566** `active` Command-text rules are a guard rail. Do not keep adding spelling rules to make the rail complete.
- **D567** `history` (superseded by D572) Pass 16 adds a simplicity review (PlanReviewSimplicity) over the locks sections. It names rules that can be merged, dropped or turned into stated limits without lowering any fail-test result. Its proposals go through the normal loop.

## Planning ends (owner decision, 2026-11-30, binding; supersedes "Autonomous review loop")

- **D568** `history` (superseded by D574) Rev 44 is the last security revision of the plan. No more Gate 1 passes are run.
- **D569** `history` (superseded by D574) One simplicity review over rev 44 follows. It may only CUT: merge rules, drop rules, or turn rules into stated limits, and it may not lower any fail-test result. PlanRev4 applies the accepted cuts as rev 45. Nothing is added.
- **D570** `active` Then implementation starts: wave −1 (the OpenSpec conversion), then waves 0–5. Remaining lock gaps are found in the code at Gate 2, where each finding is a test.
- **D571** `active` Reporting: the owner hears only at milestones (a wave's end, a blocker, or an owner terminal step).
- **D572** `history` (superseded by D574) PlanRev4's rev-44 flags are settled:
  - the `scoped` mark in capitals is kept;
  - `core/paths.mjs` is confirmed as the node lookup module;
  - the pass-16 simplicity reviewer is replaced by the one simplicity cut review above.
- **D573** `history` (superseded by D574) Simplicity cut review: 14 cuts are proposed, about 48 KB. Cuts 1–9 and 11–14 are accepted. Cut 10 (the zsh two-operand `cd` as a stated limit) is declined: it is small, security comes first, and the reviewer marked it as the least certain. PlanRev4 applies the accepted cuts as rev 45. The revision is cut-only and adds nothing.
- **D574** `active` Rev 45 is accepted as the final plan. The partial cuts (1, 2, 6, 7) are not pushed further, because deleting rule text by heuristic is not worth the risk. Next is wave −1.

## history §R, point 10: Round numbering

- **D585** `plan-reading` **10. Round numbering.** The decisions say "a FULL fourth round of the same three reviewers" after revision 8, while the reports of revision 7 are already labelled round 4 and those of revision 6 round 3; they now say "another FULL round" after revision 9. This plan says "a full round" and does not number it; rename either side.

## history §R, point 11: OpenSpec conversion: what this plan reads into the decisions

- **D586** `plan-reading` 11(a) The requirements of the plan are the ADDED deltas of the slice changes: `openspec/specs/` holds only `process/*` at conversion and fills as Main archives each wave; if the owner wants the main specs filled at conversion time, the slice changes carry MODIFIED deltas only.
- **D587** `plan-reading` 11(b) The ledger `docs/decisions.md` will pass the 300-line cap (the decisions file has about 700 lines): the plan splits it into `docs/decisions/<area>.md` with `docs/decisions.md` as the index and does not exempt it; the owner can exempt it instead.
- **D588** `plan-reading` 11(c) 13 of the 60 generated files pass the cap in the probe of 2026-11-26 (the `onboard`, `bulk-archive` and `explore` skills and commands, 354 to 575 lines) and go on the exempt list by path through `pin.json`.
- **D589** `plan-reading` 11(d) The skills exclusion works by `internal: true` in all 36 generated `SKILL.md` files (probe with the `skills` CLI 1.9.0: it lists the six `core` skills without the flag and none with it); `openspec update` removes the flag, so `regen` re-applies it and the `pin` guard checks the digests.
- **D590** `plan-reading` 11(e) The names of the guards and their files, the sidecar format of the fingerprints, the ID format `D001`, the capability names and their cut along slice lines (appendix §C), the fields and path prefixes of the ownership files (`openspec/ownership/<change>.json`: capabilities, prefixes, `wave`, `needs`; `_lists.json`: `handoff`, `generated`, `ownerMerge`), `plan-units/` and the `coverage` files (the last two live only in the conversion PR and the tag `openspec-conversion`), and the shard split (L, G1 to G4, P1 to P12) are plan choices; wave -1 proves that OpenSpec ignores the extra files and refines the names. [Revision 14: `generated` is no longer a list; the generated paths are derived from the `outputs[]` of the generators, and the `coverage` script also lives only in the conversion PR and the tag ("Plan rev 13 full review", arch P1, P2).]
- **D591** `plan-reading` 11(f) The two local reviewers each run all three checks; the decision does not say whether they split them.
- **D592** `plan-reading` 11(g) "Frozen" means that nobody edits the plan file after the conversion; it lives outside the repo, so the freeze is a rule and not a guard.
- **D593** `plan-reading` 11(h) The `skills-exclusion` check needs the network (it fetches the `skills` package) and fails when offline, never skips.
- **D594** `plan-reading` 11(i) `prepare` sets `core.hooksPath` to `.githooks`; none is set on this machine, globally or in this repo, so no existing hook is replaced.
- **D595** `plan-reading` 11(j) `docs/decisions*` belongs to Main, so D's `docs/**` in wave 4 excludes it.
- **D596** `plan-reading` 11(k) The decision lists Given/When/Then while OpenSpec's own validation checks `#### Scenario:` blocks: the `delta-lint` guard adds the Given, When and Then check on top of OpenSpec's.
- **D597** `plan-reading` 11(l) All twelve workflows are installed, but OpenSpec keeps the profile in a global file: the plan commits it as `openspec/profile.json` and runs OpenSpec against a throwaway `XDG_CONFIG_HOME`, so the owner's global profile (`core`) is not changed; the owner can change the global profile instead.
- **D598** `plan-reading` 11(m) "Sync and bulk archive only via the guarded script" and "sync into main specs forbidden" are read together: bulk archive runs the guarded script once per change and the sync workflow refuses, and the patched skills say so.
- **D599** `plan-reading` 11(n) A script splits the decisions file by bullet into IDs; Main marks `history` where a later section supersedes an earlier one, and `deferred` where a decision moved to v2.1, and the `ledger` guard cannot judge either call.

## history §R, point 12: Local gate: what this plan reads into "Local-only validation"

- **D600** `plan-reading` 12(a) A step of `npm run check` whose npm script does not exist yet is recorded `absent` (only `e2e` and `mutate` can be, before T2 and E land); `check --release` and DoD 1 fail on an absent step.
- **D601** `plan-reading` 12(b) The record proves that the steps ran on this tree on this machine, not that they were honest: a person can write a record by hand, and the skill's rule is only that a CI runner never can.
- **D602** `plan-reading` 12(c) The Linux legs run in containers of this machine's architecture (arm64), plus one `--platform linux/amd64` leg at Node 22.22.3 (emulated and slow), because the workflows run on x64; the decision names neither.
- **D603** `plan-reading` 12(d) `npm run merge` and `merge-ready` read the record from this repository's Calmer state and recompute the fingerprint of the pull request head, so a stale record cannot merge; a clone without the hook is covered by `merge` and by the owner merging gate-tooling pull requests, and a hand-written record stays possible (b).
- **D604** `plan-reading` 12(e) `release.yml` (one run per tag) and `publish.yml` (a dispatch) stay, as the decision says, and both verify `evidence/release.json` read-only at the tag; `ci.yml` stays as a dispatch-only workflow that nothing dispatches.
- **D605** `plan-reading` 12(f) Evals and the live sandbox tests are run by hand on this machine and are not part of `check`; their records are release evidence (DoD 12).
- **D606** `plan-reading` 12(g) The v2.1 "CI deprecation watch" and "CI-tier" names (§10, §17) predate "Local-only validation"; v2.0.0 relies on neither, and whether the watch runs as a scheduled GitHub workflow or on the owner's machine is decided in v2.1.
- **D607** `plan-reading` 12(h) **Where the records live.** "Plan rev 9 full review" names `~/.calmer-dev/evidence/`, and "Calmer develops itself by its own methodology" supersedes the `~/.calmer-dev` evidence and worktree home without naming a new one; this plan puts the records in this repository's repo layer, `~/.calmer/repos/<host>/<owner>/<repo>/evidence/`, where Calmer keeps per-repo state; they follow `calmer config move` at the rename and the product never reads them.
- **D608** `plan-reading` 12(i) **The dev worktree folder.** Calmer's layout names a worktree folder by the branch, or by the key in own-rules mode (§5, §7); `feat/v2` has no key, so this plan names the folder `feat-v2` (`/` replaced by `-`) until `calmer worktrees add` exists, and `adopt` takes it over as it is.
- **D609** `plan-reading` 12(j) **When `bootstrap:check` starts to bite.** "Once worktrees and leases are merged" is read as the first merged commit that holds `commands/worktrees.mjs`; before it there is nothing to pack, and the check compares the packed copy with the local `origin/feat/v2` ref without fetching.
- **D610** `plan-reading` 12(k) **Where the locks are dogfooded.** "Plan rev 9 full review" says the merge-class rows and the `--no-verify` deny are installed "through the user's client config" from wave 3a, while "Calmer develops itself by its own methodology" leaves Claude and Codex to the owner at release; this plan dogfoods the locks in OMP only (the first install, §14), and Claude Code and Codex sessions in the dev worktrees rely on the user's own git guard, the pre-push hook and `npm run merge` until release. Say if the owner wants Claude Code's hooks installed earlier; that needs an owner-run step in wave 3a.
- **D611** `plan-reading` 12(l) **What counts as gate tooling.** "Any PR that changes the gate tooling, `.githooks/**` or the OpenSpec guards" is read as the files under the path prefixes that `openspec/ownership/process-tooling.json` lists, plus the `scripts` object of `package.json` (the `gateDigest` of §13); `merge` exits 4 for such a pull request. A path list in `AGENTS.md` would be lighter and not mechanical. "Contribute design" adds the lock code (`core/authority/**`, `assets/guard/**`, `assets/contracts/clients.json`, `clients/launcher.sh`, `plugins/calmer/hooks/**`) to the owner-merge list, kept as data (`ownerMerge` in `openspec/ownership/_lists.json`) apart from the `gateDigest` prefixes; "Secret masking design" adds the masker code (`core/secrets/**`, `commands/secrets.mjs`; point 13(k)); "Plan rev 11 full review" adds the seams, the sink test, `fallback.json` and the generators of the guard and hook files.

## history §R, point 14: Plan rev 10 full review: what this plan reads

- **D628** `plan-reading` 14(c) **The index and the guards.** `INDEX.md` and the `index` guard are dropped ("Plan rev 12 full review"): `openspec list --specs` prints the capability, purpose and requirement count, and wave-0 item 16 confirms it; the permanent guards are eleven, and twelve only if the probe shows that it cannot. `order` is a step of `archive` and `coverage` runs only in the conversion (arch S3, S1); S4 (`aliases`, `deprecated`) was already the plan's (§4).
- **D630** `plan-reading` 14(g) **The `printed` stamp.** Kept; it, its handler, its body hash and its mutants go only if wave-0 item 9 shows that the native question of Claude Code and OMP carries the whole text of a part (§8), and their removal is then a task of slice GO ("Plan rev 11 full review", simplicity S8); a `handoff` entry in `openspec/ownership/_lists.json` gives GO the stamp code of `core/preview.mjs` and H1's two handlers for it.
- **D633** `plan-reading` 14(k) **The OMP installs.** Simplicity G5 cuts the table to installs after 3a, 3b and 4; the release-candidate install of wave 5 stays as a note in the last row because §18 step 1b and DoD 15 name it.

## history §R, point 15: Plan rev 11 full review: what this plan reads

- **D635** `plan-reading` 15(c) **The dev scripts.** The 21st fixed row is gone: the `npm run merge` literal sits in the merge row and `npm run dev:omp` in the lifecycle row, and both match only where `openspec/pin.json` exists (simplicity S2: the file is in every clone of this repository, a contributor's managed clone included, and a user's own script of the same name is left alone). This replaces readings (a) and (d) of point 14 in revision 11: `npm run merge` follows `permissions.merge`, so under the default `ask` each merge asks the owner natively, and the script refuses a pull request on the owner-merge list itself.
- **D636** `plan-reading` 15(d) **One pull request per call.** Arch Q1 (`npm run merge -- <pr>...` for several pull requests, one ask per wave) is not decided, so v2.0.0 keeps one pull request per call.
- **D637** `plan-reading` 15(e) **The owner-merge list.** It now holds the three seams, the sink test, the launchers, `fallback.json` and the generators of the guard and hook files (§13), which answers reading (h) of point 14 in revision 11; the sink files `assets/sinks/*.json` are not on it (the sink test is) and `assets/secrets/**` still is not (13(k)). [Changed in revision 26: the dataset is in `assets/data/secrets/`.]
- **D640** `plan-reading` 15(i) **The conversion data.** `plan-units/` and `coverage/` live in the conversion PR and the tag `openspec-conversion`; the tag points at the branch head before the commit that deletes the two folders, so the squash merge keeps them out of `main` and the tag keeps them findable. [Revision 14: the `coverage` script and its tests leave `main` as well and live only in the conversion PR and the tag ("Plan rev 13 full review").]
- **D642** `plan-reading` 15(k) **Settled readings go to the ledger.** Simplicity S4: at the conversion each settled open point becomes a ledger row of the kind `plan-reading`, and points 8 to 16 stay here only while they are open. [Revision 14: points 9 to 16 are archived here and the plan keeps points 1 to 8 and 17.] [Revision 15: the plan keeps (a), (d), (e), (g), (h) and (p) of point 17 and the rest is here as bookkeeping.]

## history §R, point 16: Plan rev 12 full review: what this plan reads

- **D646** `plan-reading` 16(d) **The new folders.** `assets/sinks/<slice>.json`, `assets/data/` and `openspec/ownership/` are found by file name. Main owns the schema and the loader of the sink files (a seam) and `_lists.json` (a slice asks Main for a `handoff` or a `generated` entry); a slice's own sink file and ownership file are in its prefixes, and the `prefix` guard lets a branch change its own ownership file. [Revision 14: `prefix` reads the allowed prefixes from the base tip and a branch may only narrow its own ownership file; `openspec/ownership/**` is on the owner-merge list; the generated paths are derived, not listed in `_lists.json` (arch N1, P1).]
- **D647** `plan-reading` 16(e) **`deferred`.** A `deferred` ledger row carries a copy of its line of §17, because the plan is frozen after the conversion; the guard checks that the pointer exists and that no requirement cites the row.
- **D648** `plan-reading` 16(f) **`plan-reading` rows.** "Archived" is read as "listed as settled in the history file"; at the conversion every open point is settled or archived, so every `plan-reading` row is exempt from the cited rule, and the guard still checks that it names its open point. [Revision 14: the readings are archived in `readings.md`, so every `plan-reading` row names its entry there.] [Revision 15: `readings.md` and the name check are dropped; a `plan-reading` row holds its text and stays exempt from the cited rule.]
- **D649** `plan-reading` 16(g) **The history file.** Main copies `local://v2-history.md` to `docs/decisions/history/plan-history.md` at the start of wave -1, before the plan units are extracted, so that no unit and no coverage exist for it; the appendix (§B to §D) is converted with the plan. [Revision 14: the history is split by a throwaway script into `docs/decisions/history/{traceability-<n>,settled,readings}.md`, each at most 300 lines, and later references are those repo paths (arch N2).] [Revision 15: the files are `{traceability-<n>,settled}.md` and `index.md`, with no `readings.md`.]

## history §R, point 17: Plan rev 13 full review: bookkeeping readings

- **D654** `plan-reading` 17(i) **The history files.** A throwaway script splits the history at the start of wave -1, and until then the plan and the appendix cite `local://v2-history.md`; at the conversion L writes a `plan-reading` row for each accepted reading of `readings.md`, to which Main first appends each point of this plan that the owner has settled, with the answer (§14). [Revision 15: the split writes `traceability-<n>.md`, `settled.md` and `index.md`; `readings.md` is dropped and the readings become `plan-reading` rows that hold their text (arch P1, simplicity 6).]
- **D655** `plan-reading` 17(j) **The wave-0 groups.** W0-A (items 2 to 6, 11 and 14), W0-C (items 7, 9, 13 and 15) and W0-G (items 8, 12 and 16) are this plan's split; Main creates the sandbox and proves the negative control first (§14). [Revision 15: the three groups own their files through `openspec/ownership/wave0-probes.json` (arch m2); see 17(s).]
- **D656** `plan-reading` 17(k) **The `coverage` script.** It leaves `main` with its tests: the last commit of the conversion PR deletes it and the tag `openspec-conversion` keeps it (§13, §14).
- **D658** `plan-reading` 17(m) **The lettering of reading 9(j).** The plan lettered two readings of point 9 as (h), the `gh issue` number read and the contribute readings; the archive keeps the first as 9(h) and calls the second 9(j), the references in §6 and point 8 cite 9(j), and the old rows of §A keep "9(h)" as they were written (§R of the history file).
- **D659** `plan-reading` 17(n) **Simplicity 4.** The review proposes that the `coverage` script ignore `Implements:` lines. The owner's list does not name it, so this plan adds only the clause that those lines are history and make no unit (§14 Layout A) and leaves the lines as they are. [Revision 15: a seeded `Implements:` line in the conversion PR proves it (simplicity §4).]
- **D662** `plan-reading` 17(q) **The ledger rows of the readings.** The decision drops `readings.md` and the check that a row names its entry, and says that the `plan-reading` rows hold the text. This plan reads that as: the history split writes the traceability files, the settled file and an index only; §R becomes the text of the rows at the conversion; and a `plan-reading` row stays exempt from the rule that a requirement cites it (16(f)) (arch P1, simplicity 6).
- **D664** `plan-reading` 17(s) **The wave-0 ownership file.** `openspec/ownership/wave0-probes.json` is the one ownership file that is not a change: it lists no capability and has a `branches` map with the prefixes of `test/w0-a`, `test/w0-c` and `test/w0-g`; `prefix` checks each branch against its own entry and `disjoint` guards the union (arch m2). [Replaced in revision 16: three ordinary ownership files, `w0-a`, `w0-c` and `w0-g`, which list no capability and no `branches` map, so that the branch `test/w0-a` matches `<type>/<change-id>` with no special case (arch P1).]
- **D673** `plan-reading` 17(am) **Docker at the start of wave 0.** The decision has wave 0 assert the single-write append on macOS and in the Linux containers, and step 1a asked for Docker only before wave 2. This plan asks once at the start of wave 0, with step 0a, so that item 8 runs in a container; if you would rather start Docker later, the Linux half of item 8 moves to the first `check:matrix` (§14, §18 step 1a). [Settled in revision 23: "Plan rev 22 full review" confirms it (arch (am)); step 1a of §18 asks to install Docker if it is missing and to start it, with step 0a.] [Changed in revision 27 ("Plan rev 26 full review under the owner priorities"): item 8 no longer asserts the single-write append, because the scan log is gone; step 1a asks for Docker for the Linux legs of the platform matrix only.]
- **D680** `plan-reading` 17(aa) **After Gate 1.** The decision says that plan revisions continue after Gate 1 and that there is no freeze, and, in "Plan rev 20 full review", that after Gate 1 only a fix for a finding that has a failing test enters the plan. This plan reads it as: a finding of Gate 1 or of a later review makes another plan revision until two passes in a row are clean and wave -1 converts it; the freeze of reading 11(g), which starts at the conversion, is unchanged, and the status paragraph says both. [Archived in revision 45: the reading only described the review loop that "Planning ends" closed.]
- **D681** `plan-reading` 17(ao) **Headings only.** The decision keeps the decision headings only on an `Implements:` line and moves the notes in brackets to history §R. Some lines also closed with a sentence on slices, capability or sources, and two head lines held an introduction. This plan reads it as: the line holds heading names and nothing else, the closing sentences sit in §R beside the notes and the introductions are paragraphs. What only a closing sentence held is restored: the prototype pointers of DR and `core/identity.mjs` in appendix §B, and `validate release` against real output (§14, §16). [Archived in revision 45: the reading only described the review loop that "Planning ends" closed.]
- **D682** `plan-reading` 17(az) **What the strip moves.** The decision lists review-round parentheticals, finding tags, retirement notes and extra `Implements:` entries. The script removes a parenthetical segment that names a review round or holds only finding tags, and a clause that says what a round changed. It keeps pointers to open readings, open points, cases and appendix sections, and the quoted round in a reading that interprets it (17(aa)); the second strip of revision 29 also takes the quoted decision names out of the body (17(bc)). The removed text is in history §R. [Archived in revision 45: the reading only described the review loop that "Planning ends" closed.]
- **D683** `plan-reading` 17(bc) **Reading pointers.** The decision moves "the reading pointers not needed for meaning" out of the plan. This plan removes the pointers to archived readings, because the sentence states the settled design, and keeps the pointers to the open readings of appendix §F3, because the owner has still to confirm each one and the pointer marks where it applies. The removed pointers are in history §R. [Archived in revision 45: the reading only described the review loop that "Planning ends" closed.]
- **D684** `plan-reading` 17, long forms of revision 17 (archived at revision 18, when point 17 became an index and appendix §F3 took the readings in at most 600 characters each; what a long form said beyond its short one is requirement text in §6): **Plan rev 13 to rev 16 full reviews: what this plan reads.** Only a reading where the plan resolves an ambiguity in the owner's words is a point here; plan bookkeeping (a rename, a lettering, a location, a file shape) is in the change table and in §R of the history file, "bookkeeping, not an open point" ("Plan rev 14 full review", simplicity 1). Each reading below is one line to change.
- **D694** `plan-reading` 17(aa), long form of revision 17: **After Gate 1.** The decision says that plan revisions continue after Gate 1 and that there is no freeze. This plan reads it as: a finding of Gate 1 or of a later review makes another plan revision until the owner approves the plan and wave -1 converts it; the freeze of reading 11(g), which starts at the conversion, is unchanged, and the status paragraph says both.

## appendix §F3: the readings of this plan

- **D713** `plan-reading` **17(ax) Extra `Implements:` entries.** The decision moves "the extra `Implements:` entries" out of the plan, and says a revision adds provenance to history, never to the plan. This plan reads "extra" as the entries that name a review round ("Plan rev N full review" or "re-review", "Plan review outcomes"); entries that name a design decision, such as "Reviewer outcomes", stay. It also drops the habit of tagging a changed section with its round: the plan and the appendix carry no such tag, the history file does. The moved entries are in history §R, so every heading is still cited.
- **D740** `plan-reading` **17(ca) Why the gate commands still refuse under a client.** The decision keeps the terminal-only refusals and removes the nested-client reason that `e2e:clients` and `evals` gave for theirs. This plan keeps the refusal for another reason: both start real clients and the evals spend real model calls on the owner's account, so the owner starts them. The decision text does not say this, and the owner confirms or changes it with the accepted risks.

## Gate harness fixes, review round 2 (row R2-HA-2)

- **D1000** `active` The container legs of the matrix excuse a skip only through a named list. A packed leg of `tests/tools/gate/matrix-leg.mjs` reads the names of its skipped tests from a second junit report and counts a skip as excused only when `tests/tools/gate/image-skips.json` names that test. The entry of the leg lists each excused skip with its spec and decision, and `verify` still refuses every other skip. The list holds the nine tests that a pinned image cannot run: the three tests of the real Codex parser, the four live OMP tests and the OMP install test (no pinned image holds either client), and the generator test of `git-options.json` (the table is generated with git 2.56.1 and the node22 image carries 2.39.5). The native leg excuses nothing, and a leg whose report of names cannot be read keeps every skip. A unit test checks that each entry names an existing spec and file and a test name that exists once, in that file. Stated limit: the two clients and the generator run only on the native leg, so a container leg proves the rest of the suite on Linux and not those nine tests.
- **D1001** `active` The matrix leg requires `node`, `git` and `ps` and no `gh`: no pinned image holds `gh`, and the requirement "A Linux matrix leg needs git and ps and excuses a skipped test only by name" asks for these three programs only. The node24 and node26 legs pin the full images by digest, in the form of the node22 pin, because a probe found neither `git` nor `ps` in the slim images that they pinned before. Each keeps the Node version of the slim pin that it replaces.
