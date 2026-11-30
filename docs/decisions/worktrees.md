# Decisions: worktrees

## Config / install / rename (locked earlier)

- **D003** `active` Prune: dry-run table by default (Markdown, readable in console and desktop apps) + plan-id; double confirmation (agent ask + client hook ask/confirm; Codex blocks); no bulk prune without double confirmation; merged = PR merged OR content in origin default (merge-tree), always confirmed with user.

## Client capabilities (local://client-capabilities-2026.md) — design implications to adopt

- **D076** `active` Keep `rdm worktrees add`; do not redirect client-native worktree bases; defer the Claude WorktreeCreate hook.

## Competitive review (local://comp-synthesis.md) — owner answers

- **D110** `active` B3: worktree bootstrap copy in v2.0.0 (`.worktreeinclude` read-only + home copy list; copy, no symlinks, no `..`, never overwrite); the setup command moves to v2.1.

## D re-examined (local://reject-{state,surfaces,coordination}.md) — owner accepted the full verdict table

- **D119** `active` Prune may delete squash-merged branches when the PR is merged and the tip is pinned under `refs/calmer/pruned/<branch>`, with confirmation in the preview. Pinning ships in v2.0.0 with prune.

## Naming, Jira, evals (owner answers 2026-11-24; reports: naming-conventions.md, jira-access.md, evals-adoption.md)

- **D177** `active` Worktree folder in own-rules mode: named by the work key (`ABC-123`); with no key, a short slug plus a 4-character suffix.
