# Decisions: docs

## Plan rev 12 full review (owner answers 2026-11-27; reports: local://plan12-review-{arch,reliability,simplicity}.md)

- **D329** `active` Appendix §A and §E move, before the conversion, to one archived file under `docs/decisions/history/`, linked from `docs/decisions.md`, and are not converted. §B, §C and §D stay.

## Review round 2 (docs-readme)

- **D990** `active` The README and the install pages state only what the commands do (R2-SU-1 and R2-SU-6, review round 2). `calmer cleanup` removes the worktrees of merged branches that hold no unsaved work, and it removes a released lease chain 30 days after its worktree and branch are gone; it creates one pin under `refs/calmer/pruned` for each pruned branch and never removes a pin, because D285 protects them, so the residue list names the pins (a user deletes one by hand with `git update-ref -d <ref>`) and the worktrees that cleanup kept. The terminal run of `calmer init` sets up the home and the folder for working copies and asks for a yes where it needs one; the agent asks the settings questions in the client and Calmer saves the answers in the three places. Two false-claim patterns of the docs tests keep the old sentences out, and the lines are the approved copy items RV-885 to RV-887.
