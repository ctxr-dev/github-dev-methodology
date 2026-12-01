## Context

Slice GC of wave 3a (plan §8 PR rules, §6 operation classes, §3 provider port). The neutral core reads one `ChangeSnapshot` and never names a provider; the GitHub provider fills it through data it owns. The hook path never builds a provider: it needs the static pattern data only.

## Decisions

- **Provider port.** `Provider{changeHost{snapshot, merge, requestReviews, reply, resolveThread, rerunChecks, checks, queue, refUrl}, governance, probes(), contracts(), guardPatterns(), scopeFacts()}`; every capability is optional. The work-item store is a separate port (D036).
- **Mapping is data.** `mapping.json` maps GitHub's words to the neutral enums (BLOCKED to blocked, DIRTY to conflicts, `action_required` to needs_action, a `[bot]` login to the kind bot, `run_attempt` to `attempt`). `timed_out`, `cancelled` and a lost runner are failure class infra; any other failure, a startup failure included, is class test. A second host adds one mapping file.
- **Operation classes.** `providers/github/guard/operations.json` is generated from the wave-0 GraphQL schema and REST dump. Each entry is classified by hand as merge, commit, push, `pr`, always-deny, `admin` or `other` (`other` carries a one-line reason); an operation that posts user text also gets `send`. Every pull-request write is `pr`, except update-branch, which is `push`. The generator exits 1 for an unclassified merge-, commit- or push-like name, for a name with `PullRequest`, `Review`, `Comment`, `Thread`, `Branch` or `Issue`, for a text field with neither `send` nor a reason, and for an `other` whose name holds `Ruleset`, `Protection`, `Environment`, `Deployment` or `Repository`. A write that no row names asks.
- **The `admin` class** asks under every authority value, in a repository that is not set up as well; approving a pending deployment and deleting or switching off a ruleset or a branch protection are always-deny rows (D456, D462).
- **Scope facts.** One read of at most 30 s tells a pull request from an issue and from an unreadable number, and returns head branch, head repository and author; a failure means ask. The 30 s is a ceiling, not a cost: a slow machine meets it later, and speed is measured by the performance gate.
- **Merge.** The verdict is bound to the head: `calmer merge` uses `merge-async` with the judged `sha`, one merge per command; `gh pr merge` carries `--match-head-commit`. A scoped dependency merge needs an allowlisted bot login, a patch or minor update, 14 days from the last head push and one successful required check. A null or empty rollup is `no checks`, not ready on automatic paths.
- **Queue and stacks are reads.** The snapshot adds `isInMergeQueue`, `isMergeQueueEnabled` and `mergeQueueEntry`; only `merged` counts as a merge. Stack writes wait for v2.1 (D083).
- **PR rules.** `calmer pr check [<n>]` reads the neutral snapshot: size (`size.mode` holds the init answer ids: `warn` warns above 200 lines or 10 files and louder above 400 or 20; `block` also exits 3 above 400 or 20; `off` is silent), title lint per merge style and the disclosure answer.
- **Governance in `doctor`** is read-only. An unreadable source is an error and never updates `fingerprint.json`; the fingerprint hashes merge methods, delete-branch, auto-merge, required checks, issue types and the locked label set.
- **Splitting guide.** The guide is a default method under the user's own rules; one init question turns it off with `splitting.guide = off`.

## Risks

- A mutation or route added after the dump is unclassified until the next dump: the rule "no row asks" and the live-schema check of `calmer drift` cover the gap.
- The owner reads the merge and guard files before they merge (D447).
