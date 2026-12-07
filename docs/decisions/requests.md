# Decisions: requests

## GitHub provider, batch D

- **D032** `active` E21: own `gh` token now; optional GitHub App mode later.
- **D034** `active` E23: budgeted request scheduler, built with proper architecture against race conditions across parallel processes sharing one token (ApiScheduler research).

## API scheduler (local://api-scheduler.md, prototype local://api-scheduler-proto/mini) — owner answers

- **D079** `active` Minimal 7-part design: one `ratelimit.sqlite` per host/login (journal DELETE, table `pace(k,v)`), gates set on 403/429 (secondary blocks all), write pacer (burst 40 then 1 per 8 s, `--fast` per run), pure classifier, ≤3 attempts with writes never retried on 5xx/transport, polling GraphQL snapshot 60 s ±15%.
- **D080** `active` Store unavailable: reads continue, writes stop (exit 7, `calmer doctor` prints the fix).
- **D081** `active` All GitHub calls through `gh api -i` (headers visible); plan sync uses GraphQL mutations. Before implementing, verify the GitHub GraphQL/REST changelog for new/changed/deprecated/removed APIs we use or should use (GraphqlFreshness research).
- **D082** `active` Node engines: >= 22.22.3 (bundled SQLite >= 3.51.3, WAL-reset bug fixed); metrics db may use WAL.
