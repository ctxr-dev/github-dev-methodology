## Why

A Calmer user who hits a problem in Calmer itself (a bug, a drift report, a wrong rule) has no guided way to send a fix back. Owner decisions D291 and D296 ask for one: Calmer guides the user from the problem to a pull request or an issue on `ctxr-dev/calmer`, by Calmer's own methodology, with evidence and a plain explanation. It is the last implementation phase of v2.0.0 (D292) and replaces the drift report filing helper that was planned for v2.1.

The work has to meet three risks: a public act under the user's name that the user did not read, a leak of this machine's private strings or of the user's own repositories into a public text, and a lock weakened by a stranger's pull request.

## What changes

- A new command family, `calmer contribute` with `start` and `send`, as a skill flow with one explicit-only slash. Every public step is a preview first; the fork comes late, after a verified fix; nothing is auto-pushed or auto-opened; the user's own repositories are never touched.
- Capability `contribute/flow`: entry, preflight, safety question, duplicate check, fix or issue, managed clone and worktree, the send preview and apply, the follow-up and the silence on rejection.
- Capability `contribute/evidence`: the typed evidence bundle, the red and green proof, the private-strings check, the noreply identity, date, signing and trailer checks, the disclosure line, the text rule set `contribution` and the templates.
- Capability `contribute/upstream`: the `Upstream` port and its GitHub adapter, the fork, push, pull request and issue writes, the denial of plain pushes from a managed clone, the maintainer routine, the repository files for outsiders and the offline and live proofs.
- Maintainer files: `CONTRIBUTING.md`, `SECURITY.md`, the pull request and issue templates, `docs/contribute.md` and `docs/dev/outside-pull-requests.md`.

## Out of scope

- The reviewer scheme for a contribution (`request-reviews` is native only for an outsider).
- The masker, the lock matrix and the posted-text engine themselves: this change calls them (`assertSendable`, `checkPostedText`, the authority core) and owns only their contribute fixtures, the rule set `contribution` data and the contribute hardening cases.
- CLA, DCO, labels and any agent `Signed-off-by`.
- Filing a private report through the advisory API: it is a hand-off to the browser.

## Impact

- Wave 4, after `status-context-split`, `selfheal-drift`, `doctor` and `skill-surfaces`. The `## Contribute` section of `SKILL.md` and `references/contributing.md` pass from `skill-surfaces` to this change after it archives.
- Owner steps (D298): enable private vulnerability reporting on the Calmer repository; for the live proof, a public throwaway upstream and a second GitHub account, or record the proof as not run with the reason.
- If wave 4 slips, the live proof and the `--from-drift` entry are cut first; the preview, the secret scan and the leak test are never cut.
