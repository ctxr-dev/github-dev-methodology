# Decisions: requests

## GitHub provider, batch D

- **D032** `active` E21: own `gh` token now; optional GitHub App mode later.
- **D034** `active` E23: budgeted request scheduler, built with proper architecture against race conditions across parallel processes sharing one token (ApiScheduler research).

## API scheduler (local://api-scheduler.md, prototype local://api-scheduler-proto/mini) — owner answers

- **D079** `active` Minimal 7-part design: one `ratelimit.sqlite` per host/login (journal DELETE, table `pace(k,v)`), gates set on 403/429 (secondary blocks all), write pacer (burst 40 then 1 per 8 s, `--fast` per run), pure classifier, ≤3 attempts with writes never retried on 5xx/transport, polling GraphQL snapshot 60 s ±15%.
- **D080** `active` Store unavailable: reads continue, writes stop (exit 7, `calmer doctor` prints the fix).
- **D081** `active` All GitHub calls through `gh api -i` (headers visible); plan sync uses GraphQL mutations. Before implementing, verify the GitHub GraphQL/REST changelog for new/changed/deprecated/removed APIs we use or should use (GraphqlFreshness research).
- **D082** `active` Node engines: >= 22.22.3 (bundled SQLite >= 3.51.3, WAL-reset bug fixed); metrics db may use WAL.

## The login read stays outside the transport (review round 1 wave 3, row RL-6, 2026-12-07)

- **D892** `active` The read of the `gh` login (`gh api user --jq .login`) stays a direct `gh api` call and does not go through the transport. The scheduler store is keyed on host and login (D079), so the transport and its scheduler cannot exist before the login is known; the read runs once per process, reads only the login string and no header, and is the one exception to "every GitHub call is `gh api -i`" (D081). Every other GitHub read and write goes through the transport. The release check "request-layer sends GitHub calls only through the transport" fails on any other direct `gh api` call, and its allowlist holds only this read, by its text, in the files that own it. The requirement "Transport: every GitHub call is gh api -i and stdout is parsed whatever the exit code" of `requests/transport` states the exception; the requirement "Scheduler: the login read that names the store is not scheduled" of `requests/scheduler` already names the same read.

## A named query is a read (review round 2, row R2-RQ-4, 2026-12-07)

- **D934** `active` A GraphQL call that names its operation is a read when the name is a valid GraphQL name, the text defines exactly one operation with that name, and that operation is a query; the transport sends the name as `operationName`. Every other case is a write: no name and the word `mutation` anywhere, an invalid name, a name defined twice or not at all, a named mutation or subscription, and a caller that asks for a write. The drift documents probe sends its ping (`query Ping` plus every shipped document) this way, so it takes no write slot, is retried like a read and falls back to the in-memory budget when the rate-limit store is down. Sending the ping through `transport.graphql` without a name would not have helped, because the shipped documents hold mutations. Pull requests `fix/request-layer-r2-graphql-operation` and `fix/selfheal-drift-r2-probe-read`; mutant M1249.

## Every gh call runs with a fixed environment (review round 4, row M1, area ou, 2026-12-12)

- **D1131** `active` The review of round 4 for request-layer (row M1, area ou) fixes the environment of every `gh` call of the transport and of the login read: `CLICOLOR_FORCE`, `GH_FORCE_TTY` and `PAGER` are removed, and `GH_PAGER=cat`, `NO_COLOR=1` and `GH_PROMPT_DISABLED=1` are set. The shell of the user is otherwise passed on, so the token and `GH_CONFIG_DIR` stay as they are (D032). Before, a forced colour or TTY made `gh api -i` wrap every header name in colour codes and colour the body, so no header was read (no request id, no `Retry-After`, no rate-limit header) and the body did not parse (D081). The overlay is one function, `ghEnvironment`, in the transport file; the exec seam already merges a per-call overlay over its environment and does not pass a key whose value is `undefined`, so a removed variable is an `undefined` entry. Cites D081, D032.
- **D1132** `active` The review of round 4 for request-layer (row M1, area ou) pins the host of every `gh` call with `GH_HOST`, set to the host of the call (`github.com` unless the transport or the login read is made for another host), and does not add `--hostname github.com` to the arguments. A `GH_HOST` of the shell used to aim a github.com call at another host; leaving the variable out would let the default host of the `gh` login decide. The ports spec (scenario "The first call reaches github.com") and its tests fix a github.com call with no `--hostname`, and changing that would widen another owner, so the pin is in the environment. A call to another host keeps its `--hostname` argument and also gets `GH_HOST`. Cites D222, D331, D892.
