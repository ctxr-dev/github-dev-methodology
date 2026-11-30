## 1. Reviewer scheme A

- [ ] 1.1 Write the tests first on `FakeProvider` and the fake `gh`: a code owner arrives 1 s after ready, a team swapped for members (no second team request), Copilot rule on (no request), an assignee-only repo, a plan-gated 403, a request on a draft, no write access; mutation proof: dropping `union: true` fails a test
- [ ] 1.2 Build the policy in `core/reviewers`: draft-silent, observe then fill, `when` rules, people before teams, requests only add
- [ ] 1.3 Build the review-requests provider file and `calmer pr request-reviews <pr> [--ready] [--dry-run]` with `request-ignored: <login>`
- [ ] 1.4 Call `planRerequests` through a stub of the frozen signature, and add the test that `request-reviews` and `pr round` end in the one `requestReviews` function
- [ ] 1.5 Add `review-people.json` data, the node-id match with the `doctor` lines and the reviewer-id tests (cases C179 and C207; mutant M60)

## 2. Snapshot and watch

- [ ] 2.1 Write the tests first: the event contract and the seed golden file, `--bounded`, a line only on a change of the tuple, a source test that `core/watch` derives no `event` or `needs_you`, `unknownReads` carried by watch
- [ ] 2.2 Build `snapshot.mjs`: the one query, the fields `association`, `id`, `writeAccess` and `commenters` with the permission read (cases C171 and C203; mutant M57), the thread `severity` (case C214; mutant M67), the no-checks clock (case C145)
- [ ] 2.3 Build `core/watch` and `calmer pr watch [--events] [--json] [--bounded <sec>]`: polling at 60 s ±15%, exit mapping from `attention.exit`, one-line output and the waiting display
- [ ] 2.4 Run the scheme A and event-contract cases against `FakeProvider` with an import-rule test (no GitHub import in the core folders)
- [ ] 2.5 At the 3a to 3b integration pass remove the `planRerequests` stub and check the seed events golden against GO's `attention` cases
