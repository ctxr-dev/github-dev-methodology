# Decisions: status

## GitHub provider, batch D

- **D035** `deferred` E24: `rdm metrics` backed by SQLite; optional vector knowledge store for long-history Q&A (MetricsStore research: node:sqlite, sqlite-vec, zero-dep constraints).
  - **v2.1 (§17):** the metrics store (slice GM: `data/<host>/metrics.sqlite` with only the tables its queries read, the nine flow metrics M1 to M7, M9 and M10 as median and p90 with no per-person breakdown, incremental ingest through the request layer, `calmer metrics` and `metrics rebuild`, and init category 8 "Measuring your work" with its question Q8.1, texts in `local://init-copy.md`; the design is `local://metrics-store-research.md`; at the conversion its decisions get the ledger status `deferred` and flip to `active` when v2.1 starts); [v2.2] the knowledge store with FTS and optional loopback-only vectors

## Metrics store research result (local://metrics-store-research.md)

- **D040** `deferred` node:sqlite (STRICT, WAL), metrics db per host at ~/.repos-dev-methodology/data/<host>/metrics.sqlite, structured data only.
  - **v2.1 (§17):** the metrics store (slice GM: `data/<host>/metrics.sqlite` with only the tables its queries read, the nine flow metrics M1 to M7, M9 and M10 as median and p90 with no per-person breakdown, incremental ingest through the request layer, `calmer metrics` and `metrics rebuild`, and init category 8 "Measuring your work" with its question Q8.1, texts in `local://init-copy.md`; the design is `local://metrics-store-research.md`; at the conversion its decisions get the ledger status `deferred` and flip to `active` when v2.1 starts)
- **D041** `deferred` Knowledge store optional (opt-in per repo): FTS5 + agent-written summaries; optional vectors via local Ollama/OpenAI-compatible endpoint stored as float32 BLOBs scanned in JS; sqlite-vec not default.
  - **v2.1 (§17):** the metrics store (slice GM: `data/<host>/metrics.sqlite` with only the tables its queries read, the nine flow metrics M1 to M7, M9 and M10 as median and p90 with no per-person breakdown, incremental ingest through the request layer, `calmer metrics` and `metrics rebuild`, and init category 8 "Measuring your work" with its question Q8.1, texts in `local://init-copy.md`; the design is `local://metrics-store-research.md`; at the conversion its decisions get the ledger status `deferred` and flip to `active` when v2.1 starts); [v2.2] the knowledge store with FTS and optional loopback-only vectors
- **D042** `history` (superseded by D082) Node engines superseded: >= 22.22.3 (see API scheduler).

## D re-examined (local://reject-{state,surfaces,coordination}.md) — owner accepted the full verdict table

- **D114** `active` v2.0.0 additions:
  - `status --json` contract;
  - frozen `--events --json` schema;
  - GitHub merge-queue passthrough: `mergeQueueEntry`, where `enqueued` is not merged and only `merged` counts; `doctor` reports queue availability;
  - a ports docs tip;
  - lease records keep client + session_id.
- **D115** `deferred` v2.1:
  - an MCP need spike (Codex sandbox);
  - `status --watch`, a gh-dash recipe, notification recipes;
  - `review brief/record` + reviewer kinds `command`/`subagent` (subagent verdict is advisory only);
  - `status --cached` with an as-of stamp;
  - an external tracker key in lease, branch and PR, plus a tracker MCP recipe;
  - `calmer checkpoint` (tree refs under `refs/calmer/checkpoints`, Stop-hook trigger, opt-in at init, 30 days / newest 10);
  - `pr land` (update-branch + retry), if metrics show need;
  - a derived `overlap`;
  - print-only `worktrees port`;
  - read-only `spec_paths` + link check;
  - opt-in stacks;
  - a `doctor` hosted-layers report.
  - **v2.1 (§17):** MCP need spike; `status --watch`, gh-dash and notification recipes; `review brief` and `review record` with command and subagent reviewer kinds (a subagent verdict is advisory only); `status --cached`; tracker MCP recipe (docs); `calmer checkpoint` (tree refs under `refs/calmer/checkpoints`, Stop-hook trigger, opt-in, 30 days or newest 10); `pr land` if metrics show the need; derived `overlap`; print-only `worktrees port`; read-only `spec_paths` and link check (OpenSpec support in user repos; Calmer's own OpenSpec tree is only for developing Calmer); stack writes (opt-in, after the live write proof; Calmer's own thin layer and the native atomic merge path only; a rebased stack is pushed by Calmer's own command after a preview, never by an agent's `git push --force`); doctor hosted-layers report
- **D116** `deferred` v2.2:
  - a read-only MCP (status, queue, context pack);
  - `status --line`;
  - owner-approved learnings;
  - tokens per lease.
  - **v2.1 (§17):** [v2.2] read-only MCP (status, queue, context pack) gated by the v2.1 spike; [v2.2] `status --line`; [v2.2] owner-approved learnings; [v2.2] tokens per lease
