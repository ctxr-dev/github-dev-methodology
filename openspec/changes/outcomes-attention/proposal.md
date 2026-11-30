## Why

Calmer v2 lets an agent wait for reviewers and checks, react to what they say and post replies on its own. Without one shared vocabulary for what a reviewer said, a single answer to "whose turn is it" and a bounded fix loop, the agent either waits forever, merges on a stale green, or posts text no one has read. The owner chose option A, "quiet and bounded", with seven rules, and made the style of posted text a first-class requirement.

## What Changes

- Add the capability `outcomes/rules`: seven outcome states, the signal-to-state table as data, the seven rules, timeouts, AI review modes, and the outsider-text rules for review threads.
- Add the capability `outcomes/attention`: the pure `attention` function with its ordered verdict list, event, reason enum, exit mapping, review snapshot additions, profile behaviour and the waiting rules of the agent.
- Add the capability `outcomes/round`: `planRerequests`, the `calmer pr round` preview and apply with its reply grammar, link expansion, digest, terminal path, `calmer pr read`, and the agent's loop on red.
- Add the capability `outcomes/posted-text`: `checkPostedText`, the text filter, the template lint and the stated limits.
- Add the review registry defaults, the outcome copy sentences and the posted-text assets, and the sink, doctor and release-check files of this slice.

## Impact

- Specs: new capabilities under `outcomes/`; no existing spec changes.
- Code: `core/outcomes`, `core/attention.mjs`, `core/round.mjs`, `core/posted-text.mjs`, `commands/pr-round.mjs`, `commands/pr-read.mjs` and the assets named in the ownership file of this change.
- Depends on `config-registry`, `test-harness` and `core-seams`. Read by `status-context-split` and by the watch loop of `reviewers-watch`, which takes `attention` as an argument.
