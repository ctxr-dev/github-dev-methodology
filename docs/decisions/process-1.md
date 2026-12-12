# Decisions: process (part 1 of 3)

## Stacked PRs (local://stacking-tools.md)

- **D055** `history` (superseded by D570) Before implementation: multi-angle plan review by several agents (blind spots, long-term stability, supportability, extensibility).

## Plan review outcomes (local://v2-review-consolidated.md) — owner answers

- **D089** `active` The agent merges the v2.0.0 PR after green CI and review, then tags and releases. Comprehensive tests in an isolated workspace and the isolated sandbox repo. Coding follows perfect-coder: no comments, the 300-line file cap, TDD, and the other repo rules.
- **D090** `history` (superseded by D570) All other review findings are accepted as defects (see the consolidated file section 1).

## Competitive review (local://comp-synthesis.md) — owner answers

- **D106** `history` (superseded by D574) A1–A17: all accepted into v2.0.0.
- **D111** `history` (superseded by D574) C: the v2.1 order is accepted as proposed.
- **D112** `history` (superseded by D113) D: the "rejected" list is NOT final. Research each item precisely: purpose, what it would add to Calmer, effort, moving parts, risk, and whether it is worth including (and in which release). Example: build an MCP surface if it dramatically increases effectiveness. Goal: powerful tooling without overengineering (RejectedItemsResearch).

## D re-examined (local://reject-{state,surfaces,coordination}.md) — owner accepted the full verdict table

- **D113** `active` Never:
  - a full MCP server;
  - merge, apply or push over MCP;
  - a TUI, dashboard or launcher;
  - notification channels in core;
  - persona agents or shipped v1 helpers;
  - Calmer's own database as truth;
  - two-way tracker sync;
  - silent model memory;
  - automatic WIP commits;
  - transcript conversion;
  - Calmer's own merge queue;
  - an intent bus or agent mail;
  - a stateful port allocator;
  - creating or managing spec folders;
  - stacks by default;
  - hosted or commercial layers;
  - quota tracking.

## PR splitting (local://pr-splitting-report.md) + part 4 — owner answers

- **D153** `history` (superseded by D574) Part 4: the v2.0.0 scope is approved as presented (plus PR splitting A+B).
- **D156** `history` (superseded by D570) Order before code: show the InitCopy texts to the owner → rewrite the plan for live inheritance, hard locks and everything decided → a short three-reviewer plan check → wave 0.

## Self-healing (owner answers 2026-11-24; report: local://selfheal.md, prototype local://selfheal-proto.tgz)

- **D195** `history` (superseded by D568) Next: plan rev 3 → three-reviewer check → the owner's final approval → wave 0.

## Plan rev 3 review (owner answers 2026-11-24; reports: local://plan3-review-{arch,reliability,simplicity}.md)

- **D196** `active` Apply every technical fix from the three reviews that needs no owner call:
  - the ports, ChangeSnapshot and bootstrap;
  - ownership by prefix, a frozen key catalog and preview format, validate-release shards;
  - the resolution algorithm with tombstones;
  - frozen schemas and golden files, `core/attention`, `pr watch --bounded`;
  - waves 3a/3b; cross-slice specs by Main, slice specs by their owners;
  - doctor-check files per slice; neutral git patterns in core; H split into H1/H2;
  - wrapper unwrapping, cd tracking, and "locked pattern + unresolvable repo = ask";
  - launcher fail-closed (trap, watchdog, node check, read-only hook path, corrupt/newer/missing policy → ask/deny);
  - a wave-0 spike on `ask` under bypass/headless;
  - the full merge-class list generated from the schema/REST dump, plus non-gh API writes, MCP write tools, git aliases and destructive git;
  - a catch-all matcher with a prefilter ⊇ fixtures;
  - OMP `eval`/`github` extraction;
  - a scoped bot login allowlist and `--match-head-commit` on the scoped allow;
  - prune with a CAS `pruning` epoch, a tip == merged-head check and unique pin names; raw destructive commands ask;
  - session_id vs lease holder checks;
  - a missing cap file with scoped = capped; a canary per client and per matcher family;
  - a fail-closed live-guard (call shapes, node-id tracking, body refs, PATH shim, a negative control);
  - non-tautological tests and mutants; G1 controls gate validity;
  - snapshots without credentials, an orphan-dir check before the old home is deleted, the uninstall residue list;
  - the naming alias trim (internal modes: template/own);
  - keys_version/since stamps only; version floors as contract rows;
  - the hook quiet-path prefilter; metrics tables derived from the queries; `core/work-key.mjs`; the no-origin root-commit fingerprint.
- **D199** `active` Scope: EVERYTHING gates v2.0.0 (no slip order).
- **D205** `active` Misc:
  - recordings and transcripts are exempt from the 300-line cap via a declared, reported exempt list;
  - built-in profile ids are reserved;
  - `drift` has no slash surface (skill-driven via the session notice).
- **D206** `history` (superseded by D568) Next: plan rev 4, then the SAME three reviewers re-review rev 4, then wave 0. New init copy (default-profile card, tracker, naming, splitting) is shown to the owner separately.

## Security review gates (owner 2026-11-24)

- **D212** `history` (superseded by D568) Gate 1: when the plan is final (after the rev 4 re-review fixes), run an OMP security review of the plan (the security-reviewer agent + the OMP security mode) before wave 0. Fix the findings in the plan, or record them as accepted risk with the owner.
- **D213** `active` Gate 2: after all implementation, before the handoff to the owner (before tag/release), run an OMP security review of the full repo (the `security_scan` device + security-reviewer agents). Fix the findings before the release. This is a DoD item.

## Plan rev 4 re-review (owner answers 2026-11-24; reports: local://plan4-review-{arch,simplicity,reliability}.md)

- **D224** `history` (superseded by D568) Next: plan rev 5 → the SAME three reviewers again → the plan security review → the owner's final approval → wave 0.

## Automation posture (owner answers 2026-11-25; report: local://automation-posture-report.md)

- **D239** `history` (superseded by D570) The posture copy and the updated Q5.7 are shown to the owner with the final plan.

## Plan rev 6 re-review (owner answers 2026-11-25; reports: local://plan6-review-{arch,reliability,simplicity}.md)

- **D247** `history` (superseded by D568) Next: plan rev 7 → the SAME three reviewers again → the plan security review → the owner's final approval → wave 0.

## Plan rev 7 re-review (owner answers 2026-11-25; reports: local://plan7-review-{arch,reliability,simplicity}.md)

- **D248** `active` Arch n1-n3 and Simp minors are applied:
  - a seed events golden by Main in wave 1;
  - GR uses a fixture mapping and a `planRerequests` stub until integration;
  - 321 is marked as a plan reading;
  - a tests-only expander for `expected.json`;
  - TTL and session binding become generic preview fields;
  - one test that `prefilter.sh` and `git-options.json` come from the same data;
  - per-slice dispatch context.
- **D253** `history` (superseded by D568) Next: plan rev 8 → a FULL fourth round of the same three reviewers → the plan security review → final approval.

## OpenSpec as the source of truth (owner 2026-11-25)

- **D254** `active` Before implementation, convert every decision and the final plan into a real OpenSpec tree in the Calmer repo itself. Use all OpenSpec capabilities and its CLI, and always follow it from then on: every later change goes through an OpenSpec change (propose → specs → design → tasks → apply → archive).
- **D255** `active` Installation validated 2026-11-25: `/opt/homebrew/bin/openspec`, OpenSpec 1.14.1 (npm, global), schema `spec-driven`, global profile `core` (propose, explore, apply, update, sync, archive), delivery both. `init --tools` supports claude, codex and oh-my-pi. A sandbox init generates skills/commands in `.claude/`, `.agents/skills/` and `.omp/`, plus `openspec/config.yaml`, `openspec/specs/` and `openspec/changes/archive/`.
- **D256** `active` Repo facts:
  - the repo has the untracked owner dir `.omp/plans/GDM_EVOLUTION_PLAN.md` and `.claude/settings.local.json`, which must not be touched or committed;
  - the repo root `.agents/plugins/marketplace.json` (Codex catalog) coexists with the generated `.agents/skills/`;
  - Calmer's zero-footprint rule applies to USER repos, not to Calmer's own repo.
- **D257** `history` (superseded by D259) Layout and guard choices: pending owner answers (OpenSpecLayout).

## OpenSpec layout (owner answers 2026-11-25) — resolves "pending owner answers (OpenSpecLayout)"

- **D258** `active` When: first finish the plan (the full review round on rev 8 + security Gate 1). Then convert everything into OpenSpec in its own PR. The owner approves, and only then comes wave 0. After the conversion, `v2-plan.md` is frozen; every edit goes through an OpenSpec change.
- **D259** `active` Layout A:
  - capabilities nested by area (config, init, naming, locks, worktrees, leases, reviewers, outcomes, posture, selfheal, tracker, splitting, metrics, release, ...);
  - every requirement has Given/When/Then scenarios;
  - one OpenSpec change per wave slice (proposal, specs, design, tasks), archived when its slice merges;
  - decisions live in an ID-ed ledger `docs/decisions.md`; each requirement carries `**Decisions**: <IDs>`, and a gate refuses unknown IDs.
- **D260** `active` Tools: `openspec init --tools claude,codex,oh-my-pi`. The owner's untracked `.omp/plans/` and `.claude/settings.local.json` stay untouched and uncommitted. The `.gitignore` must allow the generated `.claude/skills/openspec-*` and `.claude/commands/opsx/` while still ignoring `settings.local.json`. A check proves that `npx skills add` of the Calmer repo never offers the OpenSpec skills to users.
- **D261** `active` Guards in the same PR:
  - a delta lint against #2053;
  - base fingerprints against #1387;
  - a guarded archive script that writes a receipt, with a gate failing on any receipt-less archive;
  - `openspec validate --all --strict` in CI and pre-push, FAILING (not skipping) when the binary is missing;
  - the OpenSpec version pinned to 1.14.1 with `generatedBy` checks;
  - a generated `openspec/specs/INDEX.md` with a drift gate;
  - an AGENTS.md rule: every change only through an OpenSpec change.
- **D262** `active` Conversion review: two reviewers check that every ledger decision maps to a requirement or to history, that every plan requirement appears in the specs, and that `openspec validate --all --strict` is clean. Then the owner sees the result.
- **D263** `active` OpenSpec support in USER repos stays in v2.1 (`spec_paths`). This is only for developing Calmer itself.
- **D264** `active` Profile (resolves plan open point 11(l)): "use all OpenSpec capabilities" means the repo pins a custom profile with ALL workflows: propose, explore, apply, update, sync, archive, new, continue, ff, bulk-archive, verify and onboard. The guarded archive script and the receipt gate still bind every archive path, including `/opsx:archive` and bulk-archive.

## Plan rev 8 full review (owner answers 2026-11-26; reports: local://plan8-review-{arch,reliability,simplicity}.md)

- **D266** `active` Apply every fix from the three reports:
  - one owner per capability (`openspec/ownership.json`) + a `disjoint` guard, with unique requirement names; MODIFY only archived requirements;
  - slice PRs touch only `openspec/changes/<id>/**`; Main archives serially in Needs order (`waves.json` + an `order` guard);
  - a `speclock` guard;
  - receipts with before/after digests and an unbroken chain; no `--skip-specs`/`--no-validate`; a byte-identical post-archive check;
  - `regen` patches the generated archive/bulk-archive to call the guarded script; per-file digests in `pin.json`; a hermetic `internal: true` test;
  - requirements reference schemas/fixtures, and a `refs` guard;
  - `amend-<capability>-<n>` changes; `coverage.json` + a `coverage` guard;
  - a parallel sharded conversion;
  - one `checkPostedText`;
  - a generated `COMPATIBILITY.md`;
  - the first init/config set in the vanished state is a native ask (the TTY test is informational);
  - the README states the limit of the Decisions IDs.
- **D267** `active` A big slice may split into several OpenSpec changes, archived in order.
- **D268** `active` All 12 workflows are installed; sync and bulk-archive work only via the guarded script, and sync into main specs is forbidden (main specs change only by archive).
- **D270** `history` (superseded by D276, D278) Merge safety: BOTH the owner marks the CI aggregate job required (an owner step), and the agent merges only via a `ci-green` script; `bootstrap:check` fails without `core.hooksPath`.
- **D272** `active` Simplicity minors accepted: an optional `design.md` when OpenSpec allows it; bug-workaround guards have a sunset re-test; after the conversion only the ledger is live provenance.
- **D273** `history` (superseded by D568) Next: plan rev 9 → ANOTHER FULL round of the three reviewers → the security review → final approval.

## Local-only validation (owner 2026-11-26) — SUPERSEDES the CI parts of "Plan rev 8 full review" and every earlier CI decision

- **D274** `active` Trigger no reviewers on GitHub for Calmer's own PRs: no Copilot or bot review requests, and no human review requests. Checked 2026-11-26: no rulesets and no branch protection on `ctxr-dev/github-dev-methodology`.
- **D275** `active` The OpenSpec conversion gets a LOCAL review after the conversion (owner correction 2026-11-26): two local reviewer subagents check that every ledger decision maps to a requirement or to history, that every plan requirement appears in the specs, and that the specs read correctly. They run in addition to the mechanical `coverage.json` + `coverage` guard, the `ledger` guard and `openspec validate --all --strict`, all local. Nothing is requested on GitHub.
- **D276** `active` Minimize GitHub Actions minutes. Validate everything locally.
  - `ci.yml` stops running on `push`/`pull_request`; it becomes `workflow_dispatch` only, used never by default.
  - The OpenSpec CI job, the CI aggregate job, the owner step "mark the CI job required" and the CI-reading `ci-green` script are dropped.
  - `release.yml` (one run per tag) and the npm publish `workflow_dispatch` stay, because they publish.
- **D277** `active` The gate is a local pre-push hook on local evidence (skill gate-a-push-on-local-evidence):
  - `npm run check` runs `npm test`, the nine-plus OpenSpec guards, `openspec validate --all --strict`, the mutation runner, the footprint and size checks;
  - it writes a record keyed by a fingerprint of the tracked tree;
  - the pre-push hook refuses a tree no record covers;
  - `prepare` installs `core.hooksPath`, and `bootstrap:check` fails without it;
  - a CI runner can never write the record.
- **D278** `active` The agent merges a Calmer PR only when a local record covers the PR head (a local `merge-ready` script replaces `ci-green`).
- **D279** `active` The platform matrix runs locally: macOS natively, and Linux × Node 22.22.3 / 24 / 26 through local Docker containers (Docker 29.8.2 is installed), all inside `npm run check:matrix`, before each release and on demand.
- **D281** `history` (superseded by D568) The FULL rev 9 review round stays: it runs as local subagents and costs no CI minutes. The owner asked for it explicitly.

## Plan rev 9 full review (owner answers 2026-11-26; reports: local://plan9-review-{arch,reliability,simplicity}.md)

- **D282** `active` Apply every fix from the three reports:
  - arch n1-n5: `prefixes.json` + a `prefix` guard; sharded plan-units/coverage, with `locks` split three ways; `history` units need a superseded ledger ID; strict `merge-ready`; `release.yml` verifies the records read-only;
  - simplicity F1-F5: drop `speclock`; the network skills probe only in matrix/release; `refs` only at archive; `ci.yml` drift assertion;
  - reliability F1-F10:
    - the body-hash stamp, exact-command only;
    - the record requires all steps with total>0/failed=0/skipped=0 and stores the gate-tooling digest; verify runs from the base tip;
    - `npm run merge` with `--match-head-commit`; the record is required only for pushes to main, feat/v2 and tags;
    - the Docker matrix: digest-pinned images, an amd64 leg, non-root, skip = fail, tested from `npm pack`, blob-id comparison;
    - `check` runs from a clean export;
    - release/publish verify the records at the tag;
    - mode in the fingerprint;
    - the docs state "guards against mistakes, not deliberate forging".
- **D283** `history` (superseded by D288) Evidence store: slice and archive PRs use `~/.calmer-dev/evidence/<fingerprint>.json`; the release PR commits the final records so `release.yml` can verify at the tag.
- **D284** `active` Gate-tooling PRs: any PR that changes the gate tooling, `.githooks/**` or the OpenSpec guards is merged by the OWNER. From wave 3a, Calmer dogfoods itself in its dev worktrees: the merge-class rows and `--no-verify` deny are installed through the user's client config.
- **D286** `active` `merge-ready` is always strict: the head must contain the current base tip, else update and re-check.
- **D287** `history` (superseded by D568) Next: plan rev 10 → ANOTHER FULL round of the three reviewers. Owner addition: every reviewer must ALSO hunt for overengineering and propose any simplification that has no negative impact on the functional or non-functional requirements.

## Calmer develops itself by its own methodology (owner 2026-11-26) — SUPERSEDES the `~/.calmer-dev` evidence/worktree home

- **D288** `active` Option A, progressive dogfooding.
  - From the start, dev worktrees live exactly where and as Calmer would lay them out in `~/.calmer`. Until the command exists, plain `git worktree add` creates them.
  - Once worktrees and leases are merged into `feat/v2` (wave 2), development switches to `calmer worktrees add`, and existing ones are taken over with `calmer adopt`.
  - From wave 3a, the locks are dogfooded as already decided.
  - The Calmer commands used for development always come from the LAST MERGED `feat/v2` build, installed as a separate packed copy, never from the tree under change.
  - Evidence records live in this repo's state inside `~/.calmer` (replacing `~/.calmer-dev/evidence/`); the release PR still commits the final records.
  - Tests keep using a temp `CALMER_HOME` and never touch the real `~/.calmer`.
  - `~/.calmer-dev` is retired once the plan and decisions are converted into OpenSpec in the repo (the planning backup stays there until then).
- **D289** `active` The legacy v1 worktrees of this repo (e.g. `~/.github-dev-methodology/worktrees/.../feat/v1-plugin`) are taken over with `calmer adopt` once that command exists. They are no longer left to the post-release cleanup; the residue audit still verifies nothing v1 remains.
- **D290** `active` Progressive self-install into OMP (owner 2026-11-26; overrides "the agent never installs the new plugin" for OMP during development only):
  - As soon as each part is finished and merged into `feat/v2`, the agent installs that build into the owner's OMP, always from the packed copy of the last merged `feat/v2` commit, never from a tree under change.
  - The agent then asks the owner to restart the session so the plugin loads. Calmer thereby gradually develops itself using itself.
  - Before each install:
    - take a before snapshot of the OMP plugin/config state;
    - name the exact install and rollback commands in the request (rollback: `CALMER_GUARD=off` in the owner's shell, or uninstall the plugin from OMP);
    - make sure the hooks fail closed only for locked actions, so a broken build cannot lock the agent out of ordinary work.
  - At the first install, the v1 plugin is removed from OMP only (snapshots before/after), so two guards never run in one client. v1 stays in Claude and Codex until the release cleanup.
  - Claude and Codex are still installed by the owner from the README at release.

## First OMP install gap (owner 2026-11-26; resolves rev 10 open point 5 extension)

- **D294** `active` At the first v2 install into OMP (after wave 3a), when v1 is removed from OMP, run `calmer init` together with the owner in TradingTune and ctxr-dev right away, so those repos are never without a merge guard in OMP sessions.
- **D295** `history` (superseded by D568) Order: wait for ContributeBack, merge its design into rev 10, THEN the full three-reviewer round (with the overengineering hunt).

## Plan rev 10 full review (owner answers 2026-11-27; reports: local://plan10-review-{arch,reliability,simplicity}.md)

- **D317** `history` (superseded by D568) Next: plan rev 11 → a full round of the three reviewers (with the overengineering hunt) → THEN the security review (Gate 1). The owner chose both.

## Plan rev 11 full review (owner answers 2026-11-27; reports: local://plan11-review-{arch,reliability,simplicity}.md)

- **D320** `active` `npm run merge` follows `permissions.merge` for this repository, and the script itself refuses PRs on the owner-merge list. `npm run dev:omp` is always-ask. Both literals match only in a repository carrying Calmer's own sentinel.
- **D321** `active` The owner-merge list is widened with `core/output.mjs`, `core/fs-atomic.mjs`, `core/exec.mjs`, the sink test, `clients/*/launcher.sh` and `assets/guard/fallback.json` (and their generators).
- **D322** `active` Deferred to v2.1:
  - slice GM (the metrics store, the nine flow metrics and `calmer metrics*`); remove it, its area and its store from v2.0.0;
  - the conversion's `plan-units/` and `coverage/` data stay out of `main`: they live in the conversion PR and the tag `openspec-conversion`, and only the guard script is kept.
- **D323** `history` (superseded by D568) Next: plan rev 12 → a full round of the three reviewers → Gate 1.

## Plan rev 12 full review (owner answers 2026-11-27; reports: local://plan12-review-{arch,reliability,simplicity}.md)

- **D324** `active` Apply every fix from the three reports:
  - arch M1 (`openspec/ownership/<change>.json` plus `openspec/ownership/_lists.json`, read by one loader), M2 (sink modes in `assets/sinks/<slice>.json`, found by name; `owners.json`, `overlap-topics.json`, `review-people.json` move to `assets/data/`; the key loader has no skip list; the sink test fails on an unresolved kind), M3 (no Q8 copy and no `metrics` key group; a ledger status `deferred` pointing at the §17 v2.1 line), M4 (`plan-reading` rows need no separate citation once their open point is archived), P1 (one canary discovery route, `meta.canary`);
  - reliability R1 (node runs with `--no-warnings`; the launcher builds its own stderr with `calmer:` first; "empty answer" means the node stage only; cases C59 and C60), R2 (OMP registers the handler with stage 1 first, then loads data in its own `try`; a load failure blocks only stage-2-flagged calls; the worker respawns from the embedded source and is `unref()`ed; a corrupted-shard test), R3 (a per-client `denyForm`, `exit2` or `json`, from the wave-0 fixtures, never both), R5 (an `isMaskToken(mask(x))` property test over every rule example and exact case; `python -c`/`node -e` writes with a mask token ask), R6 (`machine` refuses only in schema-typed id/digest/enum/number/path fields; free text is masked; a refused write leaves the old file intact and names the field), R7 (allowed trailers `Assisted-by`/`Co-authored-by` with `noreply@anthropic.com` or the user's noreply form; `%an %ae %cn %ce` stays the authority), S3, S4 (fallback coverage derived from row data, no hand flag);
  - simplicity: `INDEX.md` and the `index` guard are dropped unless the wave-0 probe shows `openspec list --specs` cannot replace them; 7 init categories with stable ids Q1-Q7.
- **D332** `history` (superseded by D568) Next: plan rev 13 → a full round of the three reviewers → Gate 1.

## Plan rev 13 full review (owner answers 2026-11-27; reports: local://plan13-review-{arch,reliability,simplicity}.md)

- **D336** `history` (superseded by D343) Plan upkeep: open points 9-16 move to the history as "accepted readings"; the plan keeps only unanswered items. Each revision's settled block goes to history, never into the plan.
- **D337** `active` Wave 0 is dispatched to three subagents (client spikes; API probes; git and OpenSpec probes). Main keeps the sandbox creation and the live-guard negative control.
- **D338** `active` The `coverage` guard script leaves `main` as well; it lives only in the conversion PR and the tag `openspec-conversion` (supersedes "only the guard script is kept").
- **D339** `history` (superseded by D568) Next: plan rev 14 → a full round of the three reviewers → Gate 1.

## Plan rev 14 full review (owner answers 2026-11-27; reports: local://plan14-review-{arch,reliability,simplicity}.md)

- **D343** `active` Accepted readings live only in their `plan-reading` ledger rows, which hold the text; `readings.md` and the "names its entry" check are dropped.
- **D344** `history` (superseded by D568) Next: plan rev 15 → a full round of the three reviewers → Gate 1.

## Plan rev 15 full review (owner answers 2026-11-27; reports: local://plan15-review-{arch,reliability,simplicity}.md)

- **D348** `history` (superseded by D568) Next: plan rev 16 → a full round of the three reviewers → Gate 1.

## Plan rev 16 full review (owner answers 2026-11-27; reports: local://plan16-review-{arch,reliability,simplicity}.md)

- **D352** `history` (superseded by D568) Plan revisions continue after Gate 1 (no freeze). Next: plan rev 17 → a full round of the three reviewers → Gate 1.

## Plan rev 17 full review (owner answers 2026-11-28; reports: local://plan17-review-{arch,reliability,simplicity}.md)

- **D357** `history` (superseded by D568) Next: plan rev 18 → a full round of the three reviewers → Gate 1.

## Plan rev 18 full review (owner answers 2026-11-28; reports: local://plan18-review-{arch,reliability,simplicity}.md)

- **D361** `history` (superseded by D574) Conversion: appendix §F3 is the source of the `plan-reading` ledger rows (split by script at each `(letter)` marker, with a seeded test). §F1 and §F2 are excluded from the units and coverage input and become the wave-0 checklist and the copy task.
- **D362** `history` (superseded by D574) A test in the conversion fails if an open point or reading is over 600 characters.
- **D365** `history` (superseded by D568) Next: plan rev 19 → a full round of the three reviewers → Gate 1.

## Plan rev 19 full review (owner answers 2026-11-28; reports: local://plan19-review-{arch,reliability,simplicity}.md)

- **D375** `history` (superseded by D568) Next: plan rev 20 → a full round of the three reviewers → Gate 1.

## Plan rev 20 full review (owner answers 2026-11-28; reports: local://plan20-review-{arch,reliability,simplicity}.md)

- **D385** `history` (superseded by D568) Plan growth after Gate 1: only fixes for a finding that has a failing test enter the plan.
- **D386** `history` (superseded by D568) Next: plan rev 21 → a full round of the three reviewers → Gate 1.

## Plan rev 21 full review (owner answers 2026-11-28; reports: local://plan21-review-{arch,reliability,simplicity}.md)

- **D394** `history` (superseded by D570) Before Gate 1, the "what changed" tables of revisions 13-21 move from the plan header into the history file.
- **D395** `history` (superseded by D568) Next: plan rev 22 → a full round of the three reviewers → Gate 1. After Gate 1, only fixes for a finding that has a failing test enter the plan.

## Plan rev 22 full review (owner answers 2026-11-28; reports: local://plan22-review-{arch,reliability,simplicity}.md)

- **D397** `history` (superseded by D574) `Implements:` lines keep the decision headings only, before Gate 1. A throwaway script moves every parenthetical "what changed" note to history §R under "Revision N: section <§>", and a test checks that every removed sentence appears there.
- **D402** `active` Docker is installed at owner step 0a, before wave 0 (reading 17(am) confirmed).
- **D403** `history` (superseded by D568) Next: plan rev 23 → a full round of the three reviewers → Gate 1.

## Plan rev 23 full review (owner answers 2026-11-28; reports: local://plan23-review-{arch,reliability,simplicity}.md)

- **D407** `active` Main's wave-1 row names `tests/repo-rules/text-classes.test.mjs` (SC's) as an explicit file.
- **D408** `history` (superseded by D574) The 750-line plan cap is not a real limit; byte size matters, and the plan stays as is.
- **D409** `history` (superseded by D568) Next: plan rev 24 → a full round of the three reviewers → Gate 1.
