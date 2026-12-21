# Decisions: init

## Init questionnaire (collected so far)

- **D020** `history` (superseded by D130) Asked once per repo during `rdm init`, in plain language with pros/cons/consequences, defaults shown with the layer that proposes them: profile (E1), stale lifecycle (E7), generate issue forms in repo (E9), acceptance notation (E10), readiness gate mode (E11).

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D074** `active` Questions: the portable contract is "the agent asks with the client's native tool, then calls `rdm init` with flags".
- **D077** `active` SessionStart context ≤ 8,000 chars; skill text never mentions `xd://` or harness-only tool names.

## Plan review outcomes (local://v2-review-consolidated.md) — owner answers

- **D085** `active` Init: questions are asked one by one, and each is prefilled with the value inherited from the nearest higher layer (global → org → repo), so the user presses Enter through unchanged ones. `rdm config set --scope global|org|repo` writes a single key.

## Key-point review part 2 (config + init) — owner answers

- **D120** `active` Part 2 is approved, with the 16-question init list (reviewers, review-queue cap and worktree copy list are new) and default-only keys (round caps 2/3, API budget, context pack 4,000 chars).
- **D122** `history` (superseded by D134) Bulk org onboarding: v2.0.0 vs v2.1 is undecided; research the trade-offs and the best approach, then ask again (BulkOnboarding).

## Layered init model (owner answers, SUPERSEDES the earlier "repo snapshot = full explicit copy, upper layers are templates only" and "accept-all screen" designs)

- **D124** `active` `calmer init` runs at any layer (global, org or repo). Step 1 is always a multi-select of categories to override at this layer. Selecting nothing is valid: it writes this layer's config with no overrides, so everything inherits from above, or from the built-in defaults when nothing is above.
- **D125** `active` Step 2 asks only the questions of the selected categories. The first option of each question is "Inherit from <nearest layer above>: <current value>" (or "Calmer default: <value>" on the first run), followed by the other options.
- **D126** `active` Re-running init on a layer reads every layer and shows the current menu: what is overridden here, what is inherited and from where, and the effective value. A previously overridden question offers "Inherit again from <layer above>: <value>", which deletes the key from this layer; a category with no overrides left is no longer pre-checked.
- **D127** `active` All questions use the client's native question tool.
- **D130** `active` Eight categories:
  1. Work structure: profile, epic fallback, milestones.
  2. Task quality: acceptance format, readiness gate, issue forms in the repo.
  3. Pull requests: size, merge style, release-please.
  4. Review: on/off, reviewers, AI review, draft-first, limits.
  5. Permissions and safety: commit/push/merge/auto-merge, the main-checkout write fence, the Codex rules file.
  6. Transparency: AI disclosure, claiming tasks.
  7. Worktrees: the copy list.
  8. Metrics.
- **D134** `active` Bulk onboarding option 2 is superseded by this model (per-repo activation with empty selection = one step); `status --all` stays in v2.1.
- **D135** `active` PLAIN-LANGUAGE MANDATE: every category, question and option text must explain itself to a user who knows none of our terms (no jargon such as "flow profile", "combined", "squash", "lease" without a plain explanation). Use enough words that nothing gets truncated; simple language for non-experts; no cognitive overload. The same applies to the README and to every `status`/`doctor` line. The texts live in the key registry and are reviewed as a deliverable (InitCopy).

## Init copy review (local://init-copy.md) — owner answers

- **D157** `active` The copy style is approved.
- **D159** `active` Commit AI line (trailer): OFF by default.
- **D162** `active` Milestones are asked in init (Work structure); default never.
- **D164** `active` Options beyond the client limit use paging ("More choices"); without a question tool, the same text is printed as a numbered list.
- **D165** `active` Other defaults are accepted: epic label fallback; milestones never; reviewers every time; wait until ready.
- **D168** `active` Language: the canonical texts are English (all repo files and docs stay English). The skill tells the agent to present the questions in the user's conversation language when the user speaks another language; option ids and the stored values stay English. Verify that this is common practice and simple (part of JiraScope ask).

## Flexibility principles (owner answers 2026-11-24) — SUPERSEDE earlier defaults where they conflict

- **D171** `active` Respect the user's harness. At init and in `doctor`, Calmer reads (read-only) `~/.agents/**`, `~/.claude/**`, `~/.omp/**` (and `~/.codex/**`), AGENTS.md, CLAUDE.md, CONTRIBUTING.md, the PR template and the user's skill list for overlapping topics: branch names, PR titles/descriptions, commit format, PR splitting, review, worktrees, merging. For each overlap it asks: "Your rule already covers this: <quote>. Who decides: your rule (Calmer stays quiet) / Calmer?" The default is the user's rule. The answer is stored in the layer. Calmer never overrides silently.

## Plan rev 3 review (owner answers 2026-11-24; reports: local://plan3-review-{arch,reliability,simplicity}.md)

- **D202** `active` UX lean:
  - init shows only the categories that have live questions for the profile (about 4 on the default);
  - the overlap "who decides" question is asked only inside a selected category and writes that topic's own key (no `decider` key family);
  - doctor prints one line per healthy area, details only for failing rows or with `--all`.

## New init copy review (owner answers 2026-11-24; local://init-copy-v2-additions.md)

- **D207** `active` The copy additions are approved, including P0, Q1.4/Q1.4.1, Q1.5 (Work structure, global only), Q3.4-Q3.7, QO, the G1 note and Q4.6.1. The "My project's form" and "Team words" questions are dropped. The first option label is "Use Calmer's default: Branches and worktrees".
- **D210** `active` Overlap topics without a quiet value (commit format, worktrees, merging) get no question; `doctor` prints the quoted rule read-only. For review, "your rule decides" turns off reviewer requests only.

## Plan rev 4 re-review (owner answers 2026-11-24; reports: local://plan4-review-{arch,simplicity,reliability}.md)

- **D220** `active` PR create and PR ready get their OWN init question (not mapped to the push answer).
- **D221** `active` Q6.2 (commit line) is shown on `branches-only`: 5 live categories.

## Reviewer outcomes (owner answers 2026-11-25; report: local://review-outcomes-report.md)

- **D229** `active` Q5.7 `permissions.pr` applies in un-activated repos only if the user set it in global. Q6.2 is asked on its own on every profile; drop Q6.1's redundant third option. Codex rules take only global `never` answers; repo `never` answers are protected by the hook.

## Plan rev 6 re-review (owner answers 2026-11-25; reports: local://plan6-review-{arch,reliability,simplicity}.md)

- **D246** `history` (superseded by D252) Init menu page 1: "Keep everything as is" first, then the two most-used categories and "More choices".

## Plan rev 7 re-review (owner answers 2026-11-25; reports: local://plan7-review-{arch,reliability,simplicity}.md)

- **D252** `active` Init menu page 1: "Keep everything as is", Permissions & safety, Pull requests, "More choices".

## OpenSpec layout (owner answers 2026-11-25) — resolves "pending owner answers (OpenSpecLayout)"

- **D265** `active` Init copy L1 keeps the sentence naming which locks still apply after switching Calmer off in a repo (the user's own global locks and the five always-deny rows).

## Gate 1 third pass (rev 31) (owner answers 2026-11-29)

- **D463** `active` Agent token: `init` strongly recommends a separate fine-grained agent token with no merge, admin or default-branch write, and `doctor` shows the token class. With the `scoped` card the token has merge, and a default-branch ruleset requires a PR and the checks. It is a recommendation, not a requirement.

## history §R, point 15: Plan rev 11 full review: what this plan reads

- **D641** `plan-reading` 15(j) **Metrics are deferred.** Slice GM, `calmer metrics*`, the nine flow metrics and init category 8 ("Measuring your work", Q8.1) leave v2.0.0 and go to the v2.1 list (§17); the init menu then has seven categories, with the ids Q1 to Q7 stable ("Plan rev 12 full review"), where "Layered init model" says eight, because a setting with no code behind it would be a dead switch. The history file (§A) keeps the metrics rows for v2.1, and the report `local://metrics-store-research.md` keeps the design.

## Review round 1b (init-harness, 2026-12-05)

- **D811** `active` Note G1 is shown once at "your defaults", and note G2 once at the project place when the effective card is not Careful team; both come right before the card question Q5.0, and the organization place shows neither. The one-line organization hint that the session-context spec named has no approved text, so it is not shown and the spec no longer promises it. See D208 and D265.
- **D812** `active` The harness scan reads the SKILL.md of an installed plugin only when the caller names it in `skillFiles`. No module of Calmer reads a client's plugin registry or plugin cache to find those files, because each client keeps them in a different place and format. Stated limit: a normal init or doctor run scans no plugin file, so "found none" does not prove that no installed plugin carries a rule. See D171.

## Session context review round 1 (init-harness)

- **D750** `active` The session context counts the lines that the launcher adds after the lock sentence inside the 8,000 characters of D077. `buildSessionContext` takes them as `trailing` lines, reserves their room first and cuts the lines before the lock sentence to fit; the header, the cut note and the lock sentence always stay. A trailing line that cannot fit beside them is left out with every line after it, and the context counts as cut. The lines in use are the request to run `calmer probe` (about 130 characters) and a drift notice (at most 500 characters, with one answer line), so nothing is left out today; the rule keeps the cap true if a line grows. See D077 and D097.

## Review round 2 (init-harness)

- **D940** `active` `calmer init` stops when it loses the race for the sentinel. `establishHome` reads the `created` flag of the exclusive create of `~/.calmer.configured`. An init that waited at the y/N home question while another init wrote the sentinel keeps the other sentinel, writes no setting and no tool record, says that another init chose the home, and exits 4; a new run uses the home that the sentinel names. Rejected: using the other init's home after the race, because the user answered the question for a different folder. See D738 and D742.
- **D941** `active` A refused or declined home ends `calmer init` with exit 4 (needs the user), not 1. The user must act: pick another folder, or run init in a terminal. Exit 1 stays for a failure of Calmer. The scenario "A planted home with settings" of `init/session-context` said exit 1 while the code already exited 4 for the client refusal, the planted home and a declined question, so the spec follows the code, and a test now asserts the exit of `runInit`. See D547 and D742.
- **D991** `active` The init copy promises only what a flag or a command does (R2-SU-2 and R2-SU-5, review round 2). The Q4.7 text no longer says that the user can pick another choice for one session by telling the agent: `review.mode` is read from the config only, no flag of `pr watch`, `pr round` or `status` sets a mode for one session, and the first option of the same question says that Calmer has no way to override it (D918). The default Careful team card no longer says that pull requests open as drafts so that nobody gets a notice: nothing in the skill, its references or the guard makes the agent open a draft, and the card already says that every pull request step asks. No requirement asks for drafts. The approved copy follows both texts, and the init copy test reads that file.

## Review round 7 (init-harness)

- **D1346** `active` The review of round 7 (finding R7-CI3-5) makes `calmer init` for an account that has no entry in the account database print the install line of the doctor copy item (the line of the `records.account` row, from one constant), write nothing and exit 4 (needs the user), as D941 does for a refused home. Before, it ended in a raw stack trace (`calmer: unexpected error: SystemError … at accountFolder`) with exit 1. The user must act, by running Calmer as a named user that has a home folder, and exit 1 stays for a failure of Calmer. Rejected: exit 2, because the command line is right; exit 7, because no store was reached. Cites D941. Rows M3410 to M3412. No RV row.
