# Decisions: posture

## GitHub provider, batch C

- **D026** `active` E17 + general rule: ANY automatic commit/push/merge/auto-merge by an agent is an init question with options: ask every time (default) / allowed for a narrow scope (e.g. dependency-bot patch+minor after cooldown) / strictly forbidden. Never silently automatic.

## Init copy review (local://init-copy.md) — owner answers

- **D158** `active` Commit and push: the built-in default stays "ask every time" (hard lock). The narrow option "only on the branch Calmer made for the task" stays available; the owner sets it in his global layer.

## Reviewer outcomes (owner answers 2026-11-25; report: local://review-outcomes-report.md)

- **D230** `active` NEW principle (owner): the right level of automation differs by context. In companies, humans usually do these steps after observing, with minimal automation, and the risk is unacceptable. Solo developers may want maximal automation. Think these behaviours through carefully: CI reruns, re-requests, thread replies/resolves, auto-fix rounds, merges, dependency automerge, reviewer requests, PR create/ready. Investigation: AutomationPosture.

## Automation posture (owner answers 2026-11-25; report: local://automation-posture-report.md)

- **D231** `active` Option 2. One init question with three cards, Careful team [default = built-in], Balanced and Solo autopilot, plus "your own mix". The answer only pre-fills the five existing keys (`permissions.commit`, `.push`, `.pr`, `.merge`, `.auto_merge`) at the layer being edited. Nothing new is stored, and the label is derived for display.
- **D232** `active` A posture never touches a lock. The fixed-ask rows ignore it. Contexts are layers (org careful, global solo; the narrower wins).
- **D233** `active` In un-activated repos, `scoped` counts as `ask`.
- **D234** `active` `permissions.pr` widens to cover PR create/ready, reviewer requests and re-requests, thread replies, resolving threads, and CI re-runs (once per head; it counts as a round only if red again). Auto-fix rounds follow commit/push within the caps of 2 CI / 3 review.
- **D238** `deferred` Option 3 (Solo merges its own green PR) is deferred to v2.1, after sandbox evidence.
  - **v2.1 (§17):** Solo autopilot merging its own green PR (a merge scope for the user's own pull requests, after sandbox evidence; option 3)

## history §R, point 9: Plan readings that the decisions do not spell out

- **D575** `plan-reading` 9(a) `requires: change-host` on Q5.7 and Q5.8 gates the questions and not the keys: gating `permissions.pr` would leave `gh pr create` unlocked on `branches-only` and contradict the earlier note that Q5.7 is live on every profile.
- **D576** `plan-reading` 9(b) A direct thread resolve follows the pull request row's repo rules: fixed ask in a repo that is set up, and elsewhere only through a global `pr` entry, with `scoped` read as `ask`; a `permissions.pr` of `never` still denies it.
