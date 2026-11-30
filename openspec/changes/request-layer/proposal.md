## Why

Every GitHub call of Calmer v2 shares one token across parallel agents, hooks and watchers. Without one budgeted layer they trip secondary rate limits, stall hooks and hide errors. The layer is a port of the `api-scheduler-proto/mini` prototype (slice Q, wave 2) and is needed by every GitHub slice that follows.

## What Changes

- A generic pacer and store under `core/request/*`: one `ratelimit.sqlite` per host and login, gates on 403 and 429 with clipping, a write pacer, at most three attempts, and a store failure that stops writes only.
- The GitHub transport: every call is `gh api -i`, one REST version constant, a pure classifier, short error text, `assertSendable` before every spawn that carries text, and the user's own `gh` token.
- Capabilities: `requests/scheduler`, `requests/transport`.

## Impact

- Wave 2. Needs `rename-skeleton`, `core-seams` and `secrets-core`.
- Every later GitHub slice (`work-items`, `change-host`, `reviewers-watch`, `selfheal-drift`) sends its calls through this layer.
- Out of scope: GitHub App mode, the CI deprecation watch, and the metrics store (v2.1).
