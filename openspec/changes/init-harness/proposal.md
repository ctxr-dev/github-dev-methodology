## Why

Calmer's behaviour must be set by the user, not assumed. `calmer init` is where a user chooses what agents may do on their own, how branches and pull requests are named and which of their own rules Calmer must leave alone. The choice has to be easy for a non-expert (plain language, one question at a time, every answer pre-filled from the layer above), safe (a card can never raise a lock without a confirmation) and honest about what it leaves on the machine (a sentinel, a `ps` record, an optional Codex rules file). The session start context must tell the agent what is in force without costing it more than 8,000 characters, and without saying anything in a repository where nobody set Calmer up.

## What Changes

Wave 2, slice I. It adds five capabilities:

- `init/menu`: the layered init flow, the menu pages, the question rules, the binding of each question to its registry row (including the reviewer map that Q4.2 to Q4.6.1 build, the `bot` entry of `review.mode` and the typed number of Q4.10), the seven categories with their built-in defaults, and the plain-language copy.
- `init/harness-scan`: the read-only scan of the user's own agent files and the "who decides" question for overlapping topics.
- `posture/cards`: the three automation cards of Q5.0, what each writes and how they are named for display.
- `init/session-context`: activation and decline, the SessionStart context and its banner lines, the sentinel and home choice, the `ps` record and the agent-token recommendation.
- `locks/codex-rules`: the derived Codex rules file and how Codex locks are labelled until their canary is green.

It owns the init module (including the Codex rules writer), the Codex rules asset, the harness scan, the registry copy files, the overlap-topics data, the session context module and the init command.

## Impact

- Needs `rename-skeleton`, `core-seams`, `secrets-core` and `config-registry`; `doctor` and `skill-surfaces` read its output. The rows `review.enabled` and `wip.review_queue` that Q4.1 and Q4.10 bind come from `reviewers-watch`.
- The Codex rules writer, the Codex assets and the registry copy files are on the owner-merge list.
- Metrics (init category 8) are deferred to v2.1 and are not part of this change.
