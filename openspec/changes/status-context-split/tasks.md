## 1. Status (slice S, wave 3b)

- [x] 1.1 Write `core/status/*` with the five groups, the row fields and the one-line healthy repo, taking `state` and `needs_you` from `attention`.
- [x] 1.2 Write `commands/status.mjs` with the `--json` envelope and the waits in words.
- [x] 1.3 Pass the frozen status schema and the golden fixtures.
- [x] 1.4 Find the pull request of a branch through `changeHost.pullFor` when the runtime gives no evidence source.

## 2. Context pack (slice S, wave 3b)

- [x] 2.1 Write `core/context/pack.mjs`: at most 4,000 characters, built at read time, with the tracker `other` and `none` cases.
- [ ] 2.2 Make `work` pick the pack up through `ctx.contextPack`. Done: `work` already calls `kit.contextPack({ key, path })` and prints its lines after the lease lines (tested through `commands/work.mjs` with the pack from `createContextPack`). Open: the production composition root passes no `contextPack` into `buildContext` (owned by launcher-clients-fence, `bootstrap.mjs`), and `commands/work.mjs` has no `--brief-file` flag, so a brief never reaches the pack (owned by worktrees-leases).
- [x] 2.3 Wrap foreign text as untrusted through the shared one-escaped-line function and strip marker-like HTML comments.
- [x] 2.4 Flag `VERIFY:` lines by the permission read of the issue author; add cases C123 and C216 and mutant M69.

## 3. Split (slice S, wave 3b)

- [x] 3.1 Write `commands/split.mjs`, explicit only, printing a slice plan from the task's scenarios. The explicit-only frontmatter of the three client surfaces belongs to skill-surfaces.
- [ ] 3.2 Add the doctor listing of the user's own size rules and the session-context line budget. Done: `core/doctor-checks/status-context-split.mjs` lists the rules read-only, and the budget of two lines (none when `splitting.guide` is `off`) is tested on `buildSessionContext` with `guideLines`. Open: the SessionStart hook (`clients/session.mjs`) passes no `splitting` lines to `buildSessionContext`, so the session context carries none yet (owned by launcher-clients-fence); the doctor change decides how the check module is discovered.

## 4. Slice files

- [x] 4.1 Add the sink file, the doctor check and the release check of this slice. This slice writes no file kind, and a sink file must map at least one kind, so there is no sink file; the doctor check and the release check exist.
