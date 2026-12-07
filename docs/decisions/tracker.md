# Decisions: tracker

## GitHub provider, batch A

- **D009** `active` E1: support several hierarchy templates (profiles) for different teams and work surfaces; default = most used one. Needs extra research (HierarchyProfiles).
- **D010** `active` E2: (b) children target 10 / warn 25 / fail 90 counting closed; epic ≤ 6 wk, feature ≤ 2 wk, task ≤ 1 wk and one PR; successor epic via Relates-to at 90.
- **D011** `active` E3: depends on E1/E2 research outcome (profile-specific).
- **D012** `active` E4: milestone must not be required; if milestone ≈ sprint then sprints must be supported; otherwise rethink. Needs research (milestone vs iteration vs sprint). Depends on E1-E3.
- **D013** `active` E5: NO workflow or any file inside the user repo. Dependency enforcement lives in the methodology (rule/skill) and the rdm CLI (claim refusal when open blockers exist), advisory toward humans.

## GitHub provider, batch B

- **D014** `active` E6: minimal taxonomy (≈11 locked flags + extensible `area:*`, delimiter `:`), kind/priority/size native. Every label must have a human-readable description (GitHub label description field) and a plain-language name meaning; docs show slug → meaning table; slugs alone are not enough.
- **D015** `deferred` E7: stale/triage lifecycle is opt-in, asked during `rdm init` with a plain-language explanation of pros, cons and consequences; executed by `rdm` on demand, never a bot in the repo.
  - **v2.1 (§17):** `triage` and the stale lifecycle
- **D016** `active` E8: (a) archive replaced labels, never rewrite old issues.
- **D017** `active` E9: Markdown skeleton from the methodology is the default; `rdm` can generate issue forms into the repo only if the user says yes when asked (init question, default no).
- **D018** `active` E10: init question: command checklist, Gherkin WHEN/THEN, or a combination; needs research on best practice for combining (AcceptanceResearch).
- **D019** `active` E11: init question with three modes: enforced for agents (rubric ≥8/10 + 2 hard gates), advisory, or dynamic (ask the user per task/issue/epic right before work starts).

## GitHub provider, batch C

- **D027** `active` E10 research (local://acceptance-research.md): no head-to-head evidence; recommended `combined` (≤5 WHEN/THEN scenarios, each with ≥1 `VERIFY:` command or limited manual(...) line, exactly one Unchanged scenario, bugs need a `red on base` check); downgrade to `commands` for chores/docs/bugs with repro; deterministic line-based validator rules AC/A/B/C; validator never executes issue text.
- **D028** `active` E10 default at init: `combined` with automatic downgrade to `commands` for chores/docs/bugs with repro.

## Hierarchy profiles (local://hierarchy-profiles.md)

- **D043** `active` Profiles: flow (default; Epic optional → Feature/Bug → Task; validator accepts 2 or 3 levels), scrum (Epic → Story → Task + Projects v2 Iteration, optional release milestone), initiative-roadmap, oss-tracking (checklist-primary, optional sub-issues), solo, pr-only.
- **D044** `active` Org without native Epic type: init question (label `type:epic` fallback vs ask org owner to add the type).
- **D045** `active` Iterations extended only via explicit `rdm iterations extend --count N` with owner confirmation.
- **D047** `active` Switching profile: validate new/touched issues only, list legacy trees; data migration only by explicit command.
- **D048** `active` Milestone creation by agents: init question (never / when plan names a release / always).

## Init copy review (local://init-copy.md) — owner answers

- **D167** `active` The PR-only layout keeps its explanation, AND tracker keys are needed in v2.0.0: the owner uses Jira (issues always exist in advance) at another company on another computer. Scope to be clarified (JiraScope).

## Flexibility principles (owner answers 2026-11-24) — SUPERSEDE earlier defaults where they conflict

- **D173** `active` Work keys are generic. Any tracker key format (`ABC-123`, `PROJ2-9`, `#42`, a plain number) is accepted by `work <key>` and stored in the lease. Key parsing from branch names is only a fallback and follows the configured pattern; never assume a fixed prefix such as DEV.
- **D174** `history` (superseded by D184, D185) Jira in v2.0.0: the key goes in `work`, the lease and (if the patterns say so) the branch and PR title. Reading from Jira is optional, through a pluggable access method (`acli`, API token or MCP), and feeds the context pack. Calmer never writes to Jira. If the user's auth is expired, Calmer stops and asks the user to log in again; it never works around it. Research the simplest reliable read path, `acli` first (JiraAccess). Jira Cloud; code on GitHub.

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D178** `history` (superseded by D183) Jira option A: `acli` by default + API token + MCP recipe. Required: a hard kill timeout on `acli` and a site check; `--fields '*all'`. `acli` login may be web (OAuth) or token, so check the official acli command docs for both. The owner offers to install `acli` so the research can be verified live. Before release, the owner reads one ticket on the work machine through `acli` and through the token.

## Tracker access is agent-driven, not hard-coded (owner 2026-11-24) — SUPERSEDES "Jira option A"

- **D183** `active` The owner has no Jira for private use and does not want Calmer locked to tool specifics. Calmer ships NO acli adapter, token adapter or Jira field normalizer.
- **D184** `active` Instead, the skill tells the agent to use whatever tracker tool the user has (acli, jira-cli, an MCP server, a REST API, `gh`, anything else). The agent learns it dynamically: it reads the tool's `--help`, its official docs and its real response formats, the way it normally works with any CLI.
- **D185** `active` The agent then hands Calmer only neutral data: the work key (`calmer work <key>`) and, optionally, the task text for the context pack and the readiness advisory (for example `--brief-file <path>`, plain markdown). Calmer stays tracker-agnostic.
- **D186** `active` Calmer keeps the rules that are not tool-specific, as plain guidance:
  - read-only toward the tracker unless the user's own rules say otherwise;
  - if auth fails or has expired, stop and ask the user to log in again, never work around it;
  - put a time limit on any external command;
  - check that the site or project matches the configured one.
- **D187** `active` Config keeps `tracker: none | github | other` plus an optional free-text `tracker.hint` (for example "Jira Cloud at acme.atlassian.net via acli"), shown to the agent. No access-method enum.
- **D188** `active` The work machine proof ("read one ticket via acli") becomes: on a machine with a tracker, the agent reads a ticket with the user's tool by itself and starts `calmer work <key>` with its brief. This is an owner step only when such a machine is available; otherwise list it as not run.
- **D189** `history` (superseded by D574) `acli` was not found on PATH here after the owner's brew install (`command -v acli` empty; /opt/homebrew/bin has no acli). No longer needed for planning.

## New init copy review (owner answers 2026-11-24; local://init-copy-v2-additions.md)

- **D209** `active` "GitHub Issues" as the tracker on the default profile is only an agent hint. A `#42` key can go into `work`, the branch name and the PR, but Calmer reads no issues. Choose another layout to let Calmer manage tasks.

## Work-items review round 1

- **D768** `active` The review of round 1 fixes how `calmer validate tree` takes its limits. The command reads the child sizes and the depth cap from the active profile, from the fields `sizes.children`, `sizes.depthCap` and `sizes.depthCapWithoutInitiative`, and no number is built into the command. A profile that has an Initiative level uses `depthCap`, and any other profile uses `depthCapWithoutInitiative`; this moves `scrum`, `solo` and `oss-tracking` from a depth cap of 4 to the cap of 3 that D010 sets for a tree without Initiative. At 90 children the successor epic stays advice and is not a write: the check fails and tells the author to link a successor epic with Relates-to, and it creates no link. A profile that has no tree sizes has no tree to check, so `validate tree` refuses it. See D010.

## Work-items review round 2

- **D935** `active` The review of round 2 fixes how plan sync finds an issue whose create ended with an unknown outcome. The GitHub search index lags behind new issues, so a marker search can miss an issue that GitHub stored, and a rerun then created a second issue for the same key. Plan sync now resolves an unknown outcome, and every key that has a pending record in the ledger, from the REST issue listing of the issues that the user's login created since the run started (for a pending key, since its recorded time), paginated and matched on the marker on the client. The listing starts five minutes before the recorded time so that a client clock that runs ahead of GitHub does not hide the issue. A pending key is listed before any key is created, a listing that fails ends the run with no create, a listing of more than 5000 issues fails and does not guess, and a pending record without a valid time makes the ledger damaged. The search by marker stays the first dedupe of a run that has no pending record, because it covers issues of any age and any author at one call; a marker from another author is still listed as foreign and never adopted (D452). The text "run the plan again to check" is therefore true: a rerun lists before it creates. See D061.
- **D992** `active` The plan ledger lives in the repository layer: `repos/<host>/<owner>/<repo>/plan-ledger/<plan>.json` under the Calmer home (R2-SU-3, review round 2). The layout spec lists `plan-ledger/` there and the footprint allowlist and the README table list no other place, but `plan sync` wrote the ledger to `plan-ledger/<host>/<owner>/<repo>/<plan>.json` at the top of the home, so a home that held a ledger failed the footprint check and the README claim that it lists every place Calmer writes was false. The writer moves to the spec. A ledger that an earlier build wrote at the old place is not read again: plan sync finds the issues of its keys by their markers, as D935 says, so a rerun creates nothing twice.
