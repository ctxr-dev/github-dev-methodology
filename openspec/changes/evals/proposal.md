## Why

Hard locks, worktree-first work, PR splitting, verbatim tables and init questions are behaviours of real models, and no unit test proves them. The evals measure them per client against bars that are committed before any run, and a failed bar blocks the release.

## What Changes

- Adds the capability `testing/evals`: the runner `evals/run.mjs`, the five evals G1 to G5 with their bars and controls, the pure graders, the committed records, and the refusal to run under a client.
- Adds the folders `evals/cases` and `evals/graders`.

## Impact

- Wave 4 (slice EV). Needs the status, drift, doctor, skill-surface, mutation and docs changes.
- The bars file `BARS.md` is committed in wave 1 by another change; this change reads it and never edits it.
- Records are committed under the evals folder; raw transcripts stay in a gitignored folder.
