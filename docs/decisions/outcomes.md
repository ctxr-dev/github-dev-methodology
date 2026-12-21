# Decisions: outcomes

## Plan rev 4 re-review (owner answers 2026-11-24; reports: local://plan4-review-{arch,simplicity,reliability}.md)

- **D223** `history` (superseded by D225) NEW investigation (ReviewOutcomes): what is the maximally correct behaviour while waiting for reviewers, and when reviewers finish green or red? Reviewers can be agents, checks/CI jobs, bots or real people. The behaviour may depend on the selected flow/profile.

## Reviewer outcomes (owner answers 2026-11-25; report: local://review-outcomes-report.md)

- **D225** `active` Option A "quiet and bounded" with the seven rules:
  1. a verdict belongs to its head;
  2. red beats green, and the agent never dismisses a human review;
  3. missing is not clean;
  4. the ball is in one court;
  5. Calmer narrows GitHub's gate, never widens it;
  6. rounds count heads (2 CI / 3 review), one free infra rerun;
  7. wait cheaply, leave when only people remain.
  No auto-escalation of people; a wait over one business day is highlighted.
- **D226** `history` (superseded by D235) Add `calmer pr reply <thread> <text>` and `calmer pr resolve <thread>...`: class other, no lock, paced by the request layer.
- **D227** `active` Comment style (owner, very important): every comment Calmer or its agent posts (review replies, PR descriptions, issue comments) must read like a real person wrote it:
  - short, minimal, only what is necessary;
  - plain words, no shouting capitals, no junk, no over-detail.
  - If a plain-language skill is installed (ctxr-dev simple-language or similar), the agent uses it for these texts.
- **D228** `active` Accepted as defaults, but see the posture investigation: a CI rerun has no lock and counts as a round only if red again; re-request only after the reviewer's threads are fixed, outdated or answered; a scoped dependency PR inside its 14-day wait shows as waiting, not needs-you.

## Automation posture (owner answers 2026-11-25; report: local://automation-posture-report.md)

- **D235** `active` `calmer pr round <n> [--apply <id>]` replaces `pr reply`/`pr resolve`. It previews every remote step of the round and applies them after one yes. The comment-style rule applies to every posted text.
- **D237** `active` Resolving a person's review thread is an init choice (owner): "the agent never resolves a person's thread, only bot threads" vs "the agent resolves a person's thread it fixed". Add a question; the default is the safe one (never resolve a person's thread). Mention why: rulesets may require all threads resolved, so resolving would self-grant the gate.

## Plan rev 7 re-review (owner answers 2026-11-25; reports: local://plan7-review-{arch,reliability,simplicity}.md)

- **D251** `active` `pr round` replies use a CLI-enforced grammar: a template lead ("Fixed in <sha>" / "Not changed") + one short line of ~200 chars; mentions only of the thread author; URLs only to this repo; no command text or code blocks; the posted-text lint runs. The question shows the start of each reply. Owner additions:
  - the human must be able to read ALL reply texts before confirming;
  - every reference (commit sha, file, PR/issue, line) is a real link (a markdown link to the GitHub URL), never bare text.

## Plan rev 8 full review (owner answers 2026-11-26; reports: local://plan8-review-{arch,reliability,simplicity}.md)

- **D269** `active` `pr round` seen-proof: the client stamps `printed` from the real tool result (PostToolUse / tool_result); parts are sized to the measured question limit; a terminal `--apply` (the Codex path) re-prints all replies and asks y/N.

## Plan rev 17 full review (owner answers 2026-11-28; reports: local://plan17-review-{arch,reliability,simplicity}.md)

- **D353** `active` The `pr round` and `contribute send` questions keep the reply lines / title and body, sanitized. Any language is allowed. The grammar rejects Unicode classes Cc (except newline), Cf, Zl, Zp, Co and Cn, and this applies to the posted text too. Before building the question, the hook re-checks the preview file text against its digest and runs the masker plus the class filter; any difference refuses and asks for a new preview. Reading (x) names "preview text, sanitized" as the one exception to "no echoed text". Tests: a reply with U+202E, one with ESC, and a preview file edited after `--apply` was prepared (all refused).

## Plan rev 26 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan26-review-{arch,reliability,simplicity}.md)

- **D426** `active` The `printed` stamp is dropped now. Removed: its result handler, the body hash, its mutants, C42 and the question-limit part sizing. The native question shows the sanitized preview, digest-checked.

## Plan rev 27 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan27-review-{arch,reliability,simplicity}.md)

- **D436** `active` `pr round` (and `contribute send`): one round is one preview and one native question; parts are removed (no part planning, per-part apply or digest, or part copy).
  - Wave 0 records `askTextMax` per client in the exit table.
  - The hook builds a question no longer than that. A preview that does not fit is denied with a fixed reason naming the terminal path `calmer pr round <n> --apply <id>`, which prints the full text and asks y/N.
  - Test: a 20-reply round against a stub limit.

## Plan rev 28 full review under the owner priorities (owner answers 2026-11-28; reports: local://plan28-review-{arch,reliability,simplicity}.md)

- **D442** `active` Hidden-text rules for the native question (`pr round`, `contribute send`):
  - The free line of a reply allows letters, digits, spaces and plain punctuation only, and refuses `<`, `>`, `[`, `]`, `\`, the backtick and `&#`. References are `{commit …}` placeholders that the CLI expands itself.
  - Runs of spaces collapse to one, and leading or trailing spaces are refused.
  - The question puts the replies first and the counts and digest last.
  - Wave 0 also records each client's visible lines at 80×24 next to `askTextMax`, and the hook checks both limits.
  - The terminal-path `--apply` refuses when a client binary (`claude`, `codex`, `omp`) is a process ancestor, the same helper as `secrets allow`. The README calls it a hurdle, not a barrier.
  - The token-type `doctor` line prints the prefix class only and never the token; this sentence must be in the copy and the `doctor` spec.

## Gate 1 (security review of the plan, rev 29) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-{locks,secrets,outbound,supply,security-scan-report}.md)

- **D448** `active` Outsider text:
  - Only threads from people with write access and the configured bots drive the fix loop; others are shown to the user and never acted on.
  - A blocking bot thread is resolved only when it is `outdated` by a commit reachable from the head. `{commit}` must be an ancestor of the head.
  - §8 states the injection risk plainly.

## Gate 1 second pass (rev 30) (owner answers 2026-11-29; reports: ~/.calmer-dev/planning/2026-11-23/local/gate1-pass2-{locks,secrets,outbound,supply}.md)

- **D458** `active` Outbound:
  - N1: the contribute deny is keyed on the push's git common dir (the managed clone), and the CT row is aligned with "every follow-up push goes through `send --apply`". C124 gains the worktree and `git -C` fixtures.
  - N2: for `MEMBER` and `COLLABORATOR`, write, maintain or admin is read from `GET /repos/{o}/{r}/collaborators/{login}/permission` once per snapshot, with no cache file.
  - N3: a thread feeds the loop only while every comment in it is trusted. The skill reads threads and failing CI logs only through a Calmer read that wraps them as untrusted.
  - N4: a gate thread resolved by the viewer (`resolvedBy`) stays red until the bot reviews the current head or the user gives the logged override. A thread the bot resolved itself is fine.
  - N5: a contribute diff that does not fit `askTextMax`/`askLinesMax` is denied with copy (35) and goes to the terminal path, where it is printed through the `\u` escaper.
  - N6: `sessionContext` writes show the filtered value, up to 200 characters.
  - N7: `--apply <id>` is accepted only directly after `send`, `--apply=` is refused, and the refusal also checks `ClientAdapter.detect(env)`.
  - N8: each foreign text prints as one escaped line, copies of the label or wrapper inside it are escaped, and one golden case covers it.
  - N9: configured reviewers store the node id and are matched on the node id and kind; `doctor` flags an id that changed.

## Gate 1 fourth pass (rev 32) (owner answers 2026-11-30)

- **D467** `active` Outbound:
  - P4-O1, corrected fix with no new field. A gate thread counts as open, whoever resolved it, until either:
    - it is `outdated` and the bot has a review on the current head with no open top-severity thread; or
    - the user logs an override.
    The C174 leg: the bot resolves on the same head, and the thread is still red. Stated limit: anyone who can comment can ask a comment-driven bot to re-review or approve, so the barrier for a gate is a ruleset that requires a person's approval.
  - P4-O2: an outsider comment removes the thread's text from the fix loop and the context pack only. The state still comes from the trusted comments. A red thread that an outsider joined gives the verdict `you`. C172 changes from "never red" to "stays red, verdict you".
  - P4-O3: the per-commit contribute check requires `+0000` in `%ad` and `%cd`, and prints the amend command for a commit that fails.
  - P4-O4: the frozen thread shape gains a neutral `severity` enum before wave 1. It is read from the bot's own first comment, and counts as top when another actor edited that comment (`editor`/`lastEditedAt`). Whether review comments expose these fields is verified in wave 0.
  - P4-O5: a `config` entry of `touches[]` gains `from` and `to`. A new ask slot sentence lists each touched key as old → new, and the hook builds it from the preview file. The digest covers it. A golden case shows two raised keys. `cleanup --apply` likewise lists the paths and branches that it removes.
  - P4-O6: a `VERIFY:` line is flagged "ask before running" unless the issue author has write access by the permission read. A failed read counts as untrusted. Add one case for a read-only collaborator.
  - P4-O7: `pr round` on a pull request that `contrib/<id>` records runs the contribute private-strings check over the composed replies before the question. A hit stops the round with the kind and the place. Add one case.
  - P4-O8: a private security report is a web hand-off, filled from the same evidence bundle after the same private-strings check. The agent never files it through the API.

## history §R, point 9: Plan readings that the decisions do not spell out

- **D580** `plan-reading` 9(f) Reading all reply texts before confirming: the CLI prints the whole preview itself (the tool result in the conversation) and the client stamps `printed` from that result (Claude PostToolUse, OMP `tool_result`; Codex has no stamp, so a Codex round is applied by the user in a terminal), and the hook denies an unprinted, expired, foreign or superseded preview; the question carries every reply of its part, and a part is as long as the question limit that wave 0 measures allows (at most 20 replies); the agent writes references as `{commit <sha>}`, `{file <path>:<line>}`, `{pr <n>}` and `{issue <n>}` and the CLI expands them into links, checking a commit and a file locally and not reading a number.

## appendix §F3: the readings of this plan

- **D716** `plan-reading` **17(bb) Where the character rules apply.** The decision names `pr round` and `contribute send` for the hidden-text rules, and its character rules speak of "a reply". This plan applies the free-line rules (the character set, the space collapse, no leading or trailing space) to the reply lines of `pr round`. The title and body of `contribute send` keep the text filter of `contribute`, which allows markdown and fenced code, and they get the other rules: the order (text first, counts and digest last), both limits and the refusal under a client ancestor (§6, §8, §11).

## Outcomes-attention review round 1

- **D765** `active` The review of round 1 for outcomes task 6.1 states a limit: v2.0.0 writes no Status on an issue or a project item from a verdict. `flow` and `solo` do not set In progress, In review or Done, and `scrum` does not move a merged row, so the rule that a merged row stays In review is the profile data `keepMergedInReview` of D843 and nothing more. `status` and `pr watch` show the verdict, and a person, or a workflow of the project board itself, moves the item. The profile fields `statusFromVerdict` and `keepMergedInReview` stay profile data that the profile check validates, and no command reads them to write, so a later release can add the writer without a change to the profile files. The writer needs a Status call on the work-item port and a Status rule in `status` that no change of v2.0.0 owns, and a half-written Status would let the board and `status` disagree about whose turn it is. The spec of `attention` states the limit and task 6.1 closes by it.

- **D898** `active` The review of round 1 for outcomes task 6.2 states a limit: `calmer pr read <n> --log` prints the output that each failing check run reports to GitHub, which is its title, its summary, its text and up to 20 annotations, and not the full job log of a CI step. The first 100 checks of the head are read, and a header line says the output is not the full job log. Every line is untrusted text and passes the untrusted wrapper of D458. Reading the full log of a step would add a second kind of read, with its own size limit and its own permission, to the one untrusted path, and v2.0.0 does not add it: the owner reads the full log on the Actions page. A failure whose cause is not in the check output is handed off with the check name, and the agent does not guess a fix. The spec requirement "Threads and logs are read only through pr read" says this. Cites D458, D448.

- **D918** `active` The review of round 1 for outcomes task 6.4 states a limit: v2.0.0 has no writer for the logged override of a gate thread. No command, no flag of `pr round` and no hook step records an override, and no document of the plan names one: D467 and D458 say that the user may log an override, and D030 says that the user can override a review mode for one session by telling the agent, but none of them says which action writes the log. The read side stays. `core/outcomes/override.mjs` reads the log, and `pr watch`, `pr request-reviews`, `pr round` and `status` pass what it reads to the verdict, so a log that a later release writes is honoured at once. Until then a gate thread clears only when it is `outdated` and the bot has a review on the current head with no open top-severity thread of the bot. A writer would be a new action with its own native confirmation, and v2.0.0 does not add it. Limits D467 and D458. The requirements "A gate thread stays open until the bot reviews the head" and "AI review has three modes and a missing verdict is unknown" cite it.
- **D1143** `active` The review of round 4 for outcomes-attention (rows L4 and L5, area ou) states the limits of the text filter. The filter refuses the classes Cc, Cf, Zl, Zp, Co and Cn and the code points that Node does not assign, and a reply refuses the blank Braille cell U+2800 to U+28FF as a symbol; any other text keeps it. It passes lookalike letters of another script and these invisible letters and marks: U+034F, U+115F, U+1160, U+17B4, U+17B5, U+180B to U+180D, U+180F, U+3164, U+FE00 to U+FE0F, U+FFA0 and U+E0100 to U+E01EF (each was run through the filter). A character that a newer Unicode version assigns is refused as unassigned on every Node until the table is generated again at a release. The README and `doctor` say this in the same words (approved copy RV-1080), and a test runs the filter over every code point that the sentence names and over every invisible code point that passes, so an unnamed one fails. Refusing the whole Default_Ignorable set would close the limit, but it would also refuse the joiners that scripts such as Persian, Indic and emoji sequences need, and v2.0.0 keeps the stated limit. A limit is acceptable only when README and `doctor` state it in the same words. Cites D353.
- **D1145** `active` The review of round 4 for outcomes-attention (row L2, area ou) binds every reason sentence of `assets/outcome-copy/reasons.json` to the approved copy. Five sentences (review_pending, changes_requested, draft, merged, closed) had no item and no test tied the file to `tests/fixtures/copy/approved.md`, so a reworded sentence kept every test green. They are approved as RV-1075 to RV-1079, and a test requires that every sentence equals an item of the approved copy byte for byte. Cites D227, D225.

## Outcomes-attention review round 5 (rows R5-OU-8 and R5-OU-10, area ou)

- **D1212** `active` The review of round 5 for outcomes-attention (finding R5-OU-8, medium, area ou) states that a comment-only review is no verdict of a blocking person. The outcome turned green on any review, and the table row `review.commented` maps to no state, so a person who only commented on the head cleared the wait for the verdict that D225 rule 3 says a missing verdict never gives. A review in the state `commented` by a blocking person no longer counts as a review of the head and no longer turns the outcome green, so the person stays pending until an approval or a change request lands. A comment of an advisory bot or of a person who is not blocking still counts as its review. Cites D225.
- **D1214** `active` The review of round 5 for outcomes-attention (finding R5-OU-10, medium, area ou) reads a handoff record that names no pull request as covering every pull request of the upstream. The contribution apply saves the state `handoff` with `pull: null` and nothing writes the number later, so a `pr round` on the pull request that the user opened by hand skipped the private-strings check on its replies. A record in the state `handoff` with a null `pull` now names every pull request, which fails closed; a record in any other state with a null `pull` names none. Cites D467.
- **D1234** `active` The review of round 5 for outcomes-attention (finding R5-OU-25, low, area ou) stops an abbreviation or a dotted name from ending a sentence. The one-sentence rule of a reply line and the posted-text check split at every stop followed by a space, and at a stop glued to a capital letter, so `Used e.g. a map`, `Uses the U.S. spelling`, `Call foo.Bar() later`, `ASP.NET` and `api.example.Test` were counted as two sentences and refused. One function now counts sentences for both paths. A stop inside `e.g.`, `i.e.`, `vs.`, `cf.` or a title, a stop after a dotted initialism or after an ellipsis when the next word starts in lower case, and a stop glued to a capital letter inside a chain of two dots, before a call or before an upper case member do not end a sentence. A stop followed by a closing bracket or quote and a space, and a stop of another script, end one, and two real sentences next to an abbreviation are still refused. Cites D225. Tests: tests/outcomes/posted-text-sentences.test.mjs, tests/outcomes/reply-sentences.test.mjs; mutants M2731 to M2738.

## Outcomes-attention review round 6 (rows R6-OU-3 and R6-OU-9, area ou)

- **D1286** `active` The review of round 6 for outcomes-attention (finding R6-OU-3, high, area ou) keeps a thread from standing in for the verdict that D1212 took from a comment-only review. A blocking person whose reviews of the head were all comments still turned green when a thread of that person was resolved or outdated, because the outcome read any thread of the person as a verdict, so the pull request reached `all_green` with no approval. A thread now counts as the verdict only when the person has no review row at all; a person with a review row needs a review that carries a verdict. Tests: tests/outcomes/comment-only-resolved-thread.test.mjs; mutants M2984 and M2985. Cites D225 and D1212.
- **D1290** `active` The review of round 6 for outcomes-attention (finding R6-OU-9, medium, area ou) never lets `pr round` resolve a bot thread that the agent did not answer. The round closed every bot thread that was outdated by an ancestor commit, named in the replies file or not, so a thread that nobody read was closed with no reply and no reason. A bot thread is now closed only when the agent answered it with a kind other than `not_changed` and the snapshot shows it outdated. The reply step comes first, so the thread always gets its one-line reason before it is closed. Tests: tests/outcomes/round-unanswered-bot-thread.test.mjs, tests/outcomes/pr-round.test.mjs, tests/outcomes/pr-round-real-host.test.mjs; mutant M2986. Cites D237 and D448.

## Outcomes-attention review round 7 (row R7-OU-2, area ou)

- **D1310** `active` The review of round 7 for outcomes-attention (finding R7-OU-2, medium, area ou) takes the verdict from a dismissed or pending review, as D1212 took it from a comment-only review. The outcome of a reviewer turned green on any review that was not a comment of a blocking person, so a blocking person whose review was dismissed, or whose review was a pending draft, made `pr watch` print `ready: all_green [needs you]` and exit 4 although the person never approved. The check that a review judges the head already ignored both states and the green reading did not agree with it. One rule now serves both: a review counts only when it is neither `pending` nor `dismissed` nor a comment of a blocking person. The person stays owed until an approval or a change request lands, and a thread of that person does not stand in for it. Tests: tests/outcomes/dismissed-pending-review.test.mjs; mutants M3106, M3107 and M3108 (M2553 follows the new wording of the green line). Cites D225, D1212 and D1286.
