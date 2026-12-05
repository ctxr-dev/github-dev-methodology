## Why

A person who runs several agents needs one screen that says which work needs them, and an agent that starts work needs a small, safe pack of facts about it. Both must treat text from tickets and reviews as data and never as commands. Owner decisions also ask for an optional, explicit way to split a big change that never overrides the user's own rules.

## What Changes

- Add the capability `status/verdicts`: `calmer status` groups, row fields, the frozen JSON envelope, waits in words, foreign worktrees and plain-language lines.
- Add the capability `status/context-pack`: the context pack of at most 4,000 characters, its optional capability, the brief and no-tracker cases, and the untrusted-text rules (wrapper, escaped line, `VERIFY:` flag, outsider text).
- Add the capability `splitting/command`: the splitting reference, the init switch, the session-context budget, the read-only `doctor` listing, the explicit-only split command on three clients and the eval that proves it.
- Add the doctor check and the release check of this slice. It writes no file kind, so it has no sink file.

## Impact

- Specs: new capabilities under `status/` and `splitting/`; no existing spec changes.
- Code: `core/status`, `core/context/pack.mjs`, `commands/status.mjs`, `commands/split.mjs` and the assets named in the ownership file of this change.
- Depends on `config-registry`, `worktrees-leases`, `authority-core`, `reviewers-watch` and `outcomes-attention` (status takes its verdicts from `attention`).
