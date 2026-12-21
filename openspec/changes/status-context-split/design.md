## Context

`calmer status` and the context pack are read-only views over state that other slices own: leases and worktrees (`worktrees-leases`), verdicts (`outcomes-attention`), authority (`authority-core`) and the watch loop (`reviewers-watch`). This slice adds no state of its own. The one write it makes is the lease repair that `calmer status` runs first (`repairAll`, the same repair `worktrees-leases` owns, pinned by `tests/status/repair-first.test.mjs`); the context pack and `calmer split` write nothing.

## Status

Groups are ordered by who must act next: Needs you; Waiting on CI or review; Agent holds the lease; Done and prune candidates; Foreign worktrees. Each row is `{group, repo, key, branch, path, pr, state, reason, since, needs_you}`, a frozen JSON Schema committed by Main in wave 1 together with golden fixtures. A healthy repo collapses to one line. `needs_you` comes from `core/attention.mjs`, shared with `pr watch`; for a row with a pull request, `state` is the verdict and the group follows it. Needs you holds `you` and, under `ask` or `never`, `ready`, oldest `since` first.

`--json` is the stable integration contract: envelope `{proto, ok, data, warnings, errors}` with `data.needs_you`, `waiting`, `holds_lease`, `done` and `foreign`. Commands return envelopes and only the entry point prints. A wait over one business day is highlighted from `since` and is not a reason. A worktree with no lease, a detached one included, is foreign; matching uses the recorded path and common dir.

## Context pack

`calmer work` prints, below its lease, branch and worktree lines, at most `context.pack_max_chars` characters (4,000 by default) of what the repo cannot tell the agent: acceptance and `VERIFY:` lines, the Unchanged scenario, ancestor titles and decision lines, and blockers. The lease lines are not counted in the limit. It is built at read time and stored nowhere. `core/context/pack.mjs` belongs to this slice (wave 3b); `work` (wave 2) reaches it through the optional `ctx.contextPack` capability and prints the lease lines only until it lands. With tracker `other` it is built from `--brief-file`; with tracker `none` and no brief it is the lease lines only.

## Untrusted text

Everything printed from GitHub into agent context is wrapped as untrusted, and HTML comments that look like Calmer's markers are stripped. A `VERIFY:` line is flagged "from the ticket: ask before running" and never runs without asking, unless the issue's author has write access by the permission read; a failed read counts as untrusted and a collaborator with permission `read` is flagged. Rejected: flagging by association alone, because a collaborator with `read` would pass.

Foreign text prints as one escaped line through one function of the shared text module: a label of who wrote it, every newline and control character as a `\u` escape, and every copy of the label or wrapper inside the text escaped the same way. Rejected: stripping only the marker-like HTML comments, which leaves a newline and a fake label.

## Splitting

Part A is a reference document of about 120 lines, read only when a size warning points to it, with a precedence at the top (the user's request, the repo's rules and skills, Calmer's size setting, the default method). Its wording is "default" and "if you have no rule of your own", never MUST or NEVER. One init question stores `splitting.guide = off`; off injects nothing. `doctor` lists the user's own size rules read-only; the session context carries at most 2 lines. Part B is the explicit-only command `/calmer:split` (Claude Code), `/calmer-split` (OMP) and the skill `calmer-split` (Codex), which prints a slice plan from the task's scenarios. The size check on the working diff belongs to the change host slice. Proof before release is the eval G3.

## Tests

The frozen status schema and golden fixtures pass; the pack is at most 4,000 characters; untrusted wrapping holds; `work` picks the pack up through `ctx.contextPack`; foreign text in a brief is wrapped; the `VERIFY:` flag follows the permission read of the issue author (hardening cases C123 and C216; mutant M69).
