# Decisions ledger

This is the index of the ledger of binding decisions of Calmer v2. Every decision of the plan decision log has exactly one row, and so has every accepted reading of the plan. The rows live in `docs/decisions/<area>.md`; an area with more rows than fit in 300 lines is split into `<area>-1.md`, `<area>-2.md` and so on. A requirement in an OpenSpec delta cites ledger rows on its `**Decisions**:` line.

The ledger holds 1114 rows: 944 decisions (803 active, 129 history, 12 deferred) and 170 plan readings.

## ID scheme

- An ID is the letter `D` and at least three digits, for example `D264`. There is one counter for the whole ledger. The plan's case ids (`C…`) and mutant ids (`M…`) are other families and never collide with it.
- `D001` to `D574` are the decisions of the plan decision log, numbered in the order of that file. A top-level bullet of the log is one decision; its nested bullets stay in its row. The log is chronological, so a later row wins over an earlier one.
- `D575` to `D742` are plan readings, one row per reading, in the order of their sources (see "Plan readings" below).
- `D743` onward are decisions taken after the conversion, each in the file of its area.
- An ID never changes and is never reused. A new decision takes the next free number and goes into the file of its area.
- The text of a row is the text of its source, copied without shortening.

## Statuses

- `active`: the decision binds. At least one requirement cites it.
- `history`: a later row replaced it in full, or it only reported progress of the plan review. The row names the superseding IDs: `(superseded by D324)`. No requirement needs to cite it.
- `deferred`: the work is planned for v2.1 or later. The last line of the row is `**v2.1 (§17):**` followed by the clause that §17 of the plan gives. A requirement never cites it.
- `plan-reading`: a reading that the plan sets where the owner's words left a choice. The row holds the reading's text. It needs no citation, and a requirement may cite it.

## Row format

```
- **D264** `active` Text of the decision.
  - A nested bullet of the source stays indented under its row.
- **D311** `history` (superseded by D324) Text of the replaced decision.
- **D263** `deferred` Text of the deferred decision.
  - **v2.1 (§17):** The clause of §17 that defers it.
- **D575** `plan-reading` Text of the reading.
```

A row is a list item that starts with the ID in bold and the status in backticks, followed by `(superseded by D…)` for a `history` row (several IDs are separated by a comma and a space) and then the text. The `##` heading above a row names the section of the source (the decision log, the plan history §R or the plan appendix §F3) that the row came from; it only groups rows. Every list item that starts with `- **D` must be a valid row. The fenced example above is skipped.

## Citing the ledger

Every requirement of a delta spec has one line `**Decisions**: D264, D268` with comma-separated IDs. The requirement text, without that line and up to its first scenario, stays within 500 characters (D1087). The `ledger` guard fails on:

- an ID on a `**Decisions**:` line that is not in the ledger;
- a requirement whose text, counted that way, is over 500 characters;
- an ID defined twice;
- an `active` ID that no requirement cites;
- a decision that is not cited, not `history` with a superseding ID, and not `deferred`;
- a `deferred` ID that a requirement cites, or that has no pointer to its v2.1 line of §17.

`plan-reading` rows are exempt from the citation rule.

## Where the rows are

|Area|File|ID range|Rows|Active|History|Deferred|Readings|
|---|---|---|---|---|---|---|---|
|clients|[clients.md](decisions/clients.md)|D071 to D1345|47|45|1|1|0|
|config|[config.md](decisions/config.md)|D001 to D1317|22|22|0|0|0|
|contribute|[contribute.md](decisions/contribute.md)|D291 to D1350|48|45|1|0|2|
|core|[core.md](decisions/core.md)|D002 to D1291|29|27|1|0|1|
|docs|[docs.md](decisions/docs.md)|D329 to D1252|6|6|0|0|0|
|init|[init.md](decisions/init.md)|D020 to D1346|38|34|3|0|1|
|leases|[leases.md](decisions/leases.md)|D005 to D1318|28|26|1|1|0|
|locks|[locks-1.md](decisions/locks-1.md)|D024 to D472|54|51|2|1|0|
|locks|[locks-2.md](decisions/locks-2.md)|D479 to D701|87|45|0|0|42|
|locks|[locks-3.md](decisions/locks-3.md)|D702 to D1320|129|111|0|0|18|
|merge|[merge.md](decisions/merge.md)|D022 to D1039|19|16|1|2|0|
|naming|[naming.md](decisions/naming.md)|D006 to D1343|22|16|6|0|0|
|outcomes|[outcomes.md](decisions/outcomes.md)|D223 to D1310|29|25|2|0|2|
|posture|[posture.md](decisions/posture.md)|D026 to D576|10|7|0|1|2|
|process|[process-1.md](decisions/process-1.md)|D055 to D409|85|43|42|0|0|
|process|[process-2.md](decisions/process-2.md)|D415 to D1001|127|23|49|0|55|
|process|[process-3.md](decisions/process-3.md)|D1080 to D1326|29|29|0|0|0|
|release|[release.md](decisions/release.md)|D007 to D1050|16|12|1|0|3|
|requests|[requests.md](decisions/requests.md)|D032 to D1239|15|15|0|0|0|
|reviewers|[reviewers.md](decisions/reviewers.md)|D023 to D1288|30|28|0|0|2|
|secrets|[secrets.md](decisions/secrets.md)|D300 to D1076|116|63|13|0|40|
|secrets|[secrets-push.md](decisions/secrets-push.md)|D960 to D1074|6|6|0|0|0|
|secrets|[secrets-send.md](decisions/secrets-send.md)|D1071 to D1304|18|17|1|0|0|
|secrets|[secrets-mask.md](decisions/secrets-mask.md)|D1293 to D1293|1|1|0|0|0|
|selfheal|[selfheal.md](decisions/selfheal.md)|D179 to D1342|10|10|0|0|0|
|splitting|[splitting.md](decisions/splitting.md)|D021 to D151|2|2|0|0|0|
|status|[status.md](decisions/status.md)|D035 to D116|7|1|1|5|0|
|testing|[testing.md](decisions/testing.md)|D054 to D870|23|20|1|0|2|
|tracker|[tracker.md](decisions/tracker.md)|D009 to D992|33|29|3|1|0|
|worktrees|[worktrees.md](decisions/worktrees.md)|D003 to D1316|28|28|0|0|0|

The IDs of an area are not contiguous: the ID range only bounds them. To find a row, search for its ID, for example `grep -rn '\*\*D264\*\*' docs/decisions`.

The areas, by the capabilities that implement their rows:

- `clients`: client adapters for Claude Code, Codex and OMP, hook wiring, doctor, command and skill surfaces.
- `config`: layered config, key registry, resolution, profiles.
- `contribute`: contributing fixes back to Calmer.
- `core`: neutral core: ports, output, preview, contracts, identity, paths, module layout.
- `docs`: README, install pages, developer docs.
- `init`: `calmer init`, menu and questions, harness scan, session context, init copy.
- `leases`: agent identity, leases, session handoff.
- `locks`: authority and hooks: tokenizer, always-deny rows, protected paths, lock matrix, preview gate, leased refs, vanished state, self-protection, write fence, launcher.
- `merge`: merge rules, merge authority, merge scopes.
- `naming`: naming engine and modes, product and command names.
- `outcomes`: reviewer outcomes, attention, `pr round`, posted text, replies, thread resolution.
- `posture`: automation posture cards.
- `process`: how Calmer is planned and built: OpenSpec flow and guards, local gate, owner priorities, dev bootstrap, self-development.
- `release`: repository layout and rename, release sequence, legacy cleanup, definition of done.
- `requests`: request layer: scheduler, transport, rate limit, budget.
- `reviewers`: reviewer schemes, review watch, change host (GitHub provider).
- `secrets`: secret masking, dataset, allowlist, outbound sends, push scan, switches.
- `selfheal`: self-healing, drift, provider-contract drift.
- `splitting`: pull request splitting, size check, split command.
- `status`: `status`, verdicts, context pack.
- `testing`: harness, mutation runner, fake model, e2e, evals.
- `tracker`: tracker access, work items, work keys, plan sync, hierarchy profiles, Jira.
- `worktrees`: worktree location, lifecycle, cleanup, bootstrap copy.

## Plan readings

The plan history archives the readings that the plan's earlier revisions settled (§R of the plan history, which includes the former open points 9 to 16), and the plan appendix §F3 holds the readings that the security review set. Each reading has one row.

|IDs|Rows|Source|
|---|---|---|
|D575 to D584|10|history §R, point 9: Plan readings that the decisions do not spell out|
|D585 to D585|1|history §R, point 10: Round numbering|
|D586 to D599|14|history §R, point 11: OpenSpec conversion: what this plan reads into the decisions|
|D600 to D611|12|history §R, point 12: Local gate: what this plan reads into "Local-only validation"|
|D612 to D626|15|history §R, point 13: Secret masking: what this plan reads into "Secret masking design"|
|D627 to D633|7|history §R, point 14: Plan rev 10 full review: what this plan reads|
|D634 to D642|9|history §R, point 15: Plan rev 11 full review: what this plan reads|
|D643 to D650|8|history §R, point 16: Plan rev 12 full review: what this plan reads|
|D651 to D694|44|history §R, point 17: Plan rev 13 full review: bookkeeping readings|
|D695 to D742|48|appendix §F3: the readings of this plan|

The long form of revision 17 (point 17 of §R) is one row per lettered part, with the part's letter in the row text.

## Plan history

The review traceability (§A) and the settled points with the change tables of earlier revisions (§E) are archived without conversion. They have no ledger rows, no plan units and no coverage. See [the history index](decisions/history/index.md).

## Provenance

The rows were extracted from the plan decision log and from the plan readings by a throwaway script, then each decision was read against the later rows of the log to set its status. A row is `history` only when a later row replaces it in full; a row that a later row only refines stays `active`. Rows that only report the progress of the plan review (pass results, "next: revision N") are `history`, superseded by the row that ends the review or starts the implementation.

The eight open points that the plan still lists under "Conflicts and open points" are questions to the owner, not decisions. They have no rows. The owner answers them at step 0 of §18. An owner answer is a new decision and takes the next free ID.
