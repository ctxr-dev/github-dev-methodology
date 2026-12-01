## Context

Section 9 of the plan sets the request layer; the decisions D032, D034 and D079 to D082 fix its shape. The prototype `api-scheduler-proto/mini` is ported; its seven parts are the store, the gates, the write pacer, the classifier, the attempt rule, the polling rule and the failure mode of the store.

## Split between core and provider

- core/request/* holds only the generic pacer and the store. It imports nothing from providers or clients; a test enforces it.
- providers/github/transport.mjs holds `gh api -i`, the version header and the classifier.
- Sink file assets/sinks/request-layer.json lists the file kinds that this slice writes through the atomic writer.

## Store

One `ratelimit.sqlite` per host and login, journal DELETE, table `pace(k,v)`. Node 22.22.3 or newer is required because its bundled SQLite has the WAL-reset fix. BUSY is told apart from corrupt, and the busy timeout is 30 seconds. With the store unavailable, reads continue and writes exit 7; `doctor` says the file is damaged, and `calmer cleanup --only state` renames it aside after a preview (hardening case R2). Time limits are ceilings, not costs: a slow machine meets them later, and speed is measured by the performance gate, not by `npm test`.

## Gates and pacing

- A 403 or 429 sets a gate; a secondary gate blocks every call of that host and login.
- Gates are clipped on read: secondary at most now plus 15 minutes, primary at most now plus 65 minutes.
- Sleeps are slices of at most 60 seconds. Hook-path callers pass `maxWaitMs` of at most 30 seconds (R1), so a rate limit never makes a hook wait longer than that; the limit stays below the node hook deadline of 40 seconds.
- Write pacer: burst 40, then one write per 8 seconds; `--fast` for one run is a flat 1 second.
- At most three attempts; a write is never retried after a 5xx or a transport error.
- Polling reads one GraphQL snapshot per pull request every 60 seconds plus or minus 15 percent.

## Transport

- Every call is `gh api -i`; stdout is parsed whatever the exit code; a GraphQL response with `errors` is a failure.
- The REST header `X-GitHub-Api-Version: 2026-03-10` comes from one constant.
- Errors print the status, the first error and the request id, never a header dump (S30).
- Every body that leaves, and every `gh` or `git` call that carries text, passes `assertSendable` before the spawn.
- The token is the user's own `gh` token; GitHub App mode is later.
- Wave 0 re-reads the GitHub GraphQL and REST changelogs before this slice starts.
