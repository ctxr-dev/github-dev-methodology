## 1. Status (slice S, wave 3b)

- [x] 1.1 Write `core/status/*` with the five groups, the row fields and the one-line healthy repo, taking `state` and `needs_you` from `attention`.
- [x] 1.2 Write `commands/status.mjs` with the `--json` envelope and the waits in words.
- [x] 1.3 Pass the frozen status schema and the golden fixtures.
- [x] 1.4 Find the pull request of a branch through `changeHost.pullFor` when the runtime gives no evidence source.

## 2. Context pack (slice S, wave 3b)

- [x] 2.1 Write `core/context/pack.mjs`: at most 4,000 characters, built at read time, with the tracker `other` and `none` cases.
- [x] 2.2 Make `work` pick the pack up through `ctx.contextPack`. Done: `work` calls `kit.contextPack({ key, path })` and prints its lines after the lease lines (`tests/status/pack-work.test.mjs`); the production composition root passes `contextPack` into `buildContext` (`bootstrap.mjs`, asserted by `tests/seams/compose.test.mjs`); `calmer work --brief-file <path>` hands the absolute brief path to the pack (worktrees-leases #89, `tests/worktrees/brief-file.test.mjs`).
- [x] 2.3 Wrap foreign text as untrusted through the shared one-escaped-line function and strip marker-like HTML comments.
- [x] 2.4 Flag `VERIFY:` lines by the permission read of the issue author; add cases C123 and C216 and mutant M69.

## 3. Split (slice S, wave 3b)

- [x] 3.1 Write `commands/split.mjs`, explicit only, printing a slice plan from the task's scenarios. The explicit-only frontmatter of the three client surfaces belongs to skill-surfaces.
- [x] 3.2 Add the doctor listing of the user's own size rules and the session-context line budget. Done: `core/doctor-checks/status-context-split.mjs` lists the rules read-only and `calmer doctor` shows its `size-rule` rows (doctor #88, `tests/doctor/end-to-end.test.mjs`); the budget of two lines (none when `splitting.guide` is `off`) is tested on `buildSessionContext` with `guideLines`, and the SessionStart hook (`clients/session.mjs`) passes those splitting lines (launcher-clients-fence #86, `tests/launcher/session-lines.test.mjs`).

## 4. Slice files

- [x] 4.1 Add the sink file, the doctor check and the release check of this slice. This slice writes no file kind, and a sink file must map at least one kind, so there is no sink file; the doctor check and the release check exist.
