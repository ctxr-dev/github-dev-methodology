## Why

A pull request needs the right reviewers asked at the right time, and an agent needs one cheap way to wait for the result. Wave 3a slice GR builds the reviewer policy (scheme A) and the watch loop on the neutral snapshot, so both work for any host that implements `snapshot` and `requestReviews`.

## What Changes

- Adds reviewer scheme A: reviewers as configuration, draft-silent requests, observe once then add only the gap, `when` rules, stale-only re-requests through one `planRerequests`, plan-gated 403 as unavailable, reviewer identity by node id and the soft review limits (`reviewers/scheme-a`).
- Adds the watch loop and the snapshot: one GraphQL snapshot per poll, the review facts it carries, the permission read, thread severity, the `--bounded` mode and one line per change of the verdict tuple (`reviewers/watch-events`).
- Commands: `calmer pr request-reviews <pr> [--ready] [--dry-run]` and `calmer pr watch [--events] [--json] [--bounded <sec>]`.

## Capabilities

### New Capabilities

- `reviewers/scheme-a`: who is asked to review and when.
- `reviewers/watch-events`: the snapshot, the watch loop and its event output.

### Modified Capabilities

None.

## Impact

- Files: `core/watch`, `core/reviewers`, the snapshot and review-requests providers, the data file `review-people.json`, and the two commands.
- The loop takes `attention` as an argument and `request-reviews` codes against a stub of `planRerequests` until the outcomes change merges (slice GO); the 3a to 3b integration pass removes the stub and checks the events golden.
- Needs `config-registry`, `request-layer`, `authority-core` and `test-harness`; wave 3a.
