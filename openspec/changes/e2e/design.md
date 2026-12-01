## Context

The e2e layer has three commands: `npm run e2e` (offline, in `check`), `npm run e2e:live` (the sandbox repository through the live-guard, by hand) and `npm run e2e:clients` (the real clients against the fake-model server, by hand, from the owner's terminal). Each of the last two writes its own section of the evidence record.

## Offline scenarios

Run with the fake `gh` and the sandbox environment:

1. init at three layers, live inheritance, affected-repos preview, "use the place above again", an empty selection activates;
2. `branches-only` end to end with 0 GitHub calls, with the default config so that the footprint checks apply;
3. plan sync, validate, claim with blockers refused;
4. the add race, handoff and the crash repair of a killed prune and a killed create;
5. the lock matrix (generated and printed by the tests): each client fires its session start event first, as a real session does, on a healthy machine (the offline gh answers the drift probes as the real gh does, so no drift caps a scoped lock); then every row through the product hook entry point of each client, and one row of each part, decision and rule through the shipped launcher of each client, with the real pattern data and recorded per-client payloads;
6. cleanup preview and apply with ignored files, pins, the foreign table and sweep survival;
7. a secondary-limit storm with 4 processes and 0 violations;
8. format skew;
9. config move after a repo rename;
10. naming previews and an own-mode branch change;
11. drift: a simulated tool change, notice, report, cap lowers and lifts;
12. reviewer scheme A;
13. reviewer outcomes: red CI, fix, green, ready; changes requested, one `pr round`, push, one re-request, approve, ready; a silent bot skipped; a missing required approval gives `approval_required`; a check that never reports gives `blocked_by_rules`;
14. the three cards on each client: Careful team (an infrastructure red asks; changes requested writes nothing before the apply; Codex denies with the terminal instruction, naming only Calmer's own command), Balanced (pushes alone, one question per round), Solo autopilot (posts and reports afterward); under every card the force pushes, `--no-verify`, an empty commit, `gh pr review --approve` and a comment delete are denied with the terminal instruction, and a raw `resolveReviewThread` asks;
15. secret masking: a seeded token in a drift report, a handoff note, an evidence record, a `status --json`, a pull request body, the commit message of a push, a `curl` call and an MCP input is masked or denied; an allowlisted value passes only in its file; a missing or corrupt dataset denies an external send and leaves local output masked by the core rules, a stale one only warns, and a Write of a masked placeholder is denied.

## Live scenarios

Plan sync with field read-back, the PR loop, `merge-async` with a sha, labels archive, `/stacks` GET, and the shipped GraphQL documents against the real server. A step the sandbox plan cannot run (merge queue; rulesets on private Free repos) is recorded `unavailable`. Recordings refresh the fake-gh fixtures. Nothing runs on GitHub Actions; the live tests run by hand on this machine with no stored token. `e2e:live` runs the two token reads of `bootstrap:check` before its first call and exits 3 on a failure.

## Client proofs

`npm run e2e:clients` starts the real clients against the fake-model server, Codex included. Because it starts real clients, it refuses under a client ancestor, prints the line of copy item 71 and its own command for the owner's terminal, starts no client, writes no record section and exits 3 (D740).

## Risks

- The scenarios depend on handlers that other slices add to the fake `gh`; this slice starts in wave 4, after they have landed.
