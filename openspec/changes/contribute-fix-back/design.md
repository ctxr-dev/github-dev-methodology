## Context

Open point 13 of the plan asked for a way to send a fix back to Calmer. The design (`contribute-back.md`, 2026-11-26) answers it with option B, the full flow: one CLI family of three commands that reuses `work`, leases, `pr watch`, `pr round`, the drift report, `checkPostedText` and the preview and `--apply` gate. The fork, which is the first public act, comes late, after a verified fix. Every public step is a preview first; nothing is auto-pushed or auto-opened; the user's own repositories are never touched.

Slice CT is wave 4 and runs parallel to D, E and EV. It needs `status-context-split`, `selfheal-drift`, `doctor` and `skill-surfaces`. The product is about 1,100 to 1,500 lines in about 11 files under 300 lines each [estimate].

## Goals and non-goals

- Goal: a guided path from a Calmer problem to one pull request or one issue on `ctxr-dev/calmer`, safe by order: fork last, draft when the evidence is partial, web hand-off as the fallback.
- Goal: every posted text is checked once, by shared engines, and carries the disclosure line.
- Non-goal: a reviewer scheme, CLA or DCO, labels, a second masker, a second digest or a second refuse path.

## Flow decisions

1. **Entry.** The user asks, or says yes to "send a fix" after a drift report (`--from-drift <id>` reads the already redacted report), or a `doctor` line mentions it. Never self-started, never offered twice in a session. A failing Calmer command offers only the report. No claim comments, no pings.
2. **Preflight (about five reads).** Login, token kind, `viewerPermission`, pull request and issue policy, installed against latest release. Write access: `calmer work`. Older release: update first.
3. **Safety question.** Yes or unsure: a private report only, as a hand-off to the browser, filled from the evidence bundle after the private-strings check. Rejected: filing it through the advisory API, because the user would not see the write first.
4. **Duplicate check.** Three searches fit the 30-a-minute search limit; a failed search stops the flow.
5. **Issue or fix.** A fix needs a defect or a drift update, a failing fixture-only test (or docs only), at most 400 lines and 20 files, and a repository open to outsiders. Everything else is an issue only, with no fork and no clone.
6. **Start (local only).** A normal managed clone with the upstream as `origin`. Rejected: `gh repo fork --clone`, which makes the fork `origin` and moves the repository identity of Calmer's records. A bare clone has no `origin/<default>`. The clone's local config holds the noreply identity, `commit.gpgsign=false` and `tag.gpgsign=false`. `work` makes the worktree and the lease, and the repo layer with the profile `oss-tracking` only if missing.
7. **Fix by the project's method.** OpenSpec change, failing test first, small Conventional commits; the project's `AGENTS.md` and `CONTRIBUTING.md` win. The contributor does not archive, because archives are serial. Bootstrap is `npm run bootstrap:check` in contributor mode; the gate is `npm run check`.
8. **Proof.** `send` runs the changed tests on a clean export of the base tip (must fail) and of the head (must pass). The numbers in the text come from the record.
9. **Send.** No flag prints the preview; `--apply <id>` writes. The writes are the fork if missing, one push to `fork`, one pull request or one issue. Resumable and idempotent, no force-push, the fork's default branch untouched.
10. **After opening.** `pr watch --bounded`, `pr round` within the round caps, a `status` row. `attention` reads "waiting on the maintainers". Changes requested: fix in the same worktree and push with `send --apply`; base moved: merge `origin/<default>`. Closed unmerged: silence.

## Zero footprint, writes and authority

- Nothing is written into the user's repositories. The clone, worktree, lease, bundle and record live under `~/.calmer`; the home tree gains `clones/` and `contrib/<id>/`, which appear only after an explicit yes at `contribute start`. The footprint helper proves it in every scenario.
- Fork and issue: `gh repo fork` and `gh issue create` join the generic-ask list (the REST forms already match "non-GET `gh api`"); Codex denies with the terminal instruction. A pull request to the upstream asks, because `scoped` cannot hold when the head repository is not the base repository. `contribute send --apply` is a fixture of the fixed `--apply` row (always ask) and needs the `printed` stamp. A raw push by the agent still meets the push row, and a plain push from a managed clone is denied.
- The managed clone and the contribution worktrees are working files: the protected-path ask exempts them, apart from their `.git` entry and the client hook settings (reading 9(j)).
- The lock matrix stays at its size, because these are fixtures of existing rows.

## Upstream port

`Upstream{viewer, repoPolicy, fork, push, createPull, createIssue, search}` is a separate optional port, built by `bootstrap` as `ctx.upstream` for `github.com/ctxr-dev/calmer` with the user's credentials, whatever the current repository. The contribute core consumes it and never names GitHub; the GitHub adapter is `providers/github/upstream.mjs` with `contracts/contribute.json`. A stub, `tests/helpers/fake-upstream.mjs`, serves the unit tests. A fixture runs `contribute` from a repository with no origin.

The adapter uses REST through the request layer: `POST /repos/{o}/{r}/forks` and `POST …/pulls` with `head:"user:branch"` and `maintainer_can_modify: true`, and a plain `git` push to a `fork` remote. Rejected: `gh pr create --dry-run`, which may still push, so it is no preview. An organisation-owned head is unsupported (cli/cli#10093). Maintainer edits stay on: a fresh fork holds no secrets.

Outsider limits that shape the adapter: REST issue creation silently drops labels, assignees, type and fields without push access, so only title and body are sent and the result is read back; a fine-grained token cannot open a pull request on a repository it does not own, so it gets a prefilled compare URL; pull request and issue creation can be limited to collaborators, which the GraphQL preflight reads. Wave 0 verifies the facts that the design marks unverified: the 403 on the fork and cross-fork pull request calls with a fine-grained token, whether an empty `X-Oauth-Scopes` header means fine-grained, the four policy fields on a public repository without write access, and the search limit.

### Upstream method shapes

Every method is async. A read makes no write call. A rejection is an `Error` with a one-line message that starts with `calmer: `. An error of the request layer keeps its `code` (`request_failed` or `rate_limited`) and its `status`. A refusal by the adapter has `code` `upstream_refused` and one `reason` from the list at the end of this section; the core reads the code and the reason, never the class. The port also holds `target`, the string `github.com/ctxr-dev/calmer`. The core gets neutral words only: permissions are `write` and `read`, states are `open`, `closed` and `merged`.

| Method | Arguments | Result | Writes |
| --- | --- | --- | --- |
| `viewer()` | none | `{login, noreply, tokenKind, permission, fork}` | none |
| `repoPolicy()` | none | `{repo, permission, archived, pullRequests, issues, defaultBranch, baseTip, latestRelease, reportUrl}` | none |
| `fork()` | none | `{repo, url, created}` | the fork, only if it is missing |
| `push(args)` | `{dir, branch, sha}` | `{repo, branch, sha, pushed}` | one push of `sha` to `refs/heads/<branch>` of the fork |
| `createPull(args)` | `{title, body, base, branch, draft, onPosted?}` | `{kind: "pull", number, url, state, draft, created}` or `{kind: "handoff", url, bodyInUrl}` | one pull request, or none |
| `createIssue(args)` | `{title, body, since, onPosted?}` | `{kind: "issue", number, url, state, created}` | one issue |
| `search(args)` | `{kind, terms, limit?}` | `[{kind, number, title, url, state}]` | none |

- `viewer()`: `login` is the github.com login. `noreply` is `<id>+<login>@users.noreply.github.com`, the address for the clone's local identity. `tokenKind` is `fine-grained`, `classic` or `unknown`, read from the prefix class of the token that `gh auth token` prints; the token is never kept and never returned. `permission` is the user's `viewerPermission` on the upstream. `fork` is `{state, repo, reason}`: `repo` is `<login>/calmer`; `state` is `missing` (no readable repository of that name), `ready` (a fork whose parent is the upstream) or `refused`, and then `reason` is `name_taken` (the repository is not a fork) or `parent` (a fork of another repository); otherwise `reason` is `null`. This read is how the preview learns the fork state without calling `fork()`.
- `repoPolicy()`: `permission` as above. `pullRequests` is `open` when this user may open a pull request (write access, or an outsider where pull requests are enabled, creation is open to everyone and forking is allowed) and `closed` otherwise. `issues` is `open` when issues are enabled and this user may create one, else `closed`. An archived repository gives `closed` for both. `defaultBranch` is its name, `baseTip` the sha of its head or `null`, `latestRelease` the tag name of the latest release or `null`, and `reportUrl` the page for a private vulnerability report, which the flow prints and never files through the API.
- `fork()`: creates the fork under the user's login only if no readable repository of that name exists, with the default branch only, then waits for it (12 reads, 5 seconds apart [estimate]) and checks its parent. It reuses a fork that is ready and valid, so a rerun is a no-op with `created: false`. `url` is the web address of the fork.
- `push({dir, branch, sha})`: `dir` is the managed clone or a contribution worktree, `sha` is the commit the preview showed and `branch` the name below `refs/heads/`. It waits for the fork and checks its parent as `fork()` does, adds the `fork` remote of the verified fork if the clone has none, and runs one plain `git push --porcelain fork <sha>:refs/heads/<branch>` with `gh` as the credential helper, never with force, never with `--no-verify`. `pushed` is `false` when the fork's branch already holds `sha`. It never pushes the default branch of the fork.
- `createPull({title, body, base, branch, draft, onPosted})`: `base` is `defaultBranch` of the policy. It first lists `pulls?head=<login>:<branch>&state=all`; a pull request of any state found there is the answer with `created: false`, and a closed one is never reopened or made again. Otherwise it posts `{title, body, head: "<login>:<branch>", base, draft, maintainer_can_modify: true}` and no label. `onPosted({number, url})` runs once, right after the post returns and before any other call, so the core can write the number to `contrib/<id>`; it does not run when a pull request already exists. The adapter then reads the pull request back and answers with what GitHub shows. With a fine-grained token, or when GitHub answers 403 "Resource not accessible", it makes no pull request call (or stops after that one) and answers `{kind: "handoff", url, bodyInUrl}`: `url` is the prefilled compare address, and `bodyInUrl` is `false` when the text was too long for an address and only the title is in it; the core then prints the body for the user to paste.
- `createIssue({title, body, since, onPosted})`: `since` is an ISO 8601 time that the core records before its first attempt. It lists `issues?creator=<login>&since=<since>&state=all`, ignores pull requests, and answers with an issue of the same title and body with `created: false`. Otherwise it posts `{title, body}` and nothing else, runs `onPosted` as above, and reads the issue back by its number.
- `search({kind, terms, limit})`: `kind` is `issue` or `pull`; `terms` are plain strings that the adapter quotes and caps at 80 characters each; a term keeps letters, digits and the marks `._/#-`, and every other character becomes a space, so a term cannot carry a qualifier out of its quotes. The query is `repo:ctxr-dev/calmer is:issue` (or `is:pr`) and the quoted terms, at most 256 characters. `limit` is a whole number from 1 to 100 and defaults to 5. The answer is a plain array, empty when nothing matches. It rejects on any failure, and also when GitHub says the answer is incomplete, with the reason `search_incomplete`, because unknown is not clean.

Reasons of `upstream_refused`: `fork_name_taken` (a repository of that name that is not a fork), `fork_parent` (the parent is not the upstream), `fork_not_ready` (not readable within the bounded wait), `forking_blocked` (forking is disabled or GitHub refused it), `push_rejected` (the fork's branch holds commits that `sha` lacks; never forced), `push_default_branch` (`branch` is the fork's default branch), `push_failed` (git failed for another reason), `remote_mismatch` (the clone's `fork` remote is not the verified fork or has a separate push address), and `search_incomplete`.

## Evidence and posted text

- The evidence bundle is a typed allowlist. DR's redactor removes `~`, the user name, e-mail addresses and tokens; the shared masker refuses what remains; CT keeps no pattern list.
- Three kinds of evidence are labelled in the body: verifiable by anyone, contributor-run and informational, and the maintainer's own record. A record that misses a step gives a draft and a "Not run here" line.
- Disclosure is mandatory upstream, whatever the user's own setting: an AI line and an `Assisted-by: <tool>:<model>` trailer. No agent `Signed-off-by`, no labels, no CLA or DCO. A post whose base repository is the Calmer upstream is the one place where the text names Calmer by design.
- The rule set `contribution` of `checkPostedText` allows links to the upstream and to the drift row's changelog link only, one fenced block of at most 20 lines, and requires the AI line.
- The pull request template reads: title `fix(<area>): <plain sentence>`; what was wrong; what I changed (two or three sentences); red before and green after (`node --test <file>`); what I ran (`check`, tree id, counts, "I ran it myself, please run it again"); not run here; versions in one line; help from AI. The issue template has the same shape.

## Private strings, identity and the hardening

- **Private-strings check.** One implementation, called by `send`, by `pr round` on a pull request that a `contrib/<id>` record names, and by the outbound send scan for any text whose target repository is the upstream of a record, however the text reaches the call. The target is read from every form that names it; an unknown target counts as the upstream while a record exists. Rejected: running it on every send (a user's own repositories name their own owners and a hit would be a false deny), and leaving it to `send` (every follow-up reply goes public through `pr round` or a raw comment).
- **Inputs.** `$HOME` and the user name come from the account database, not the environment; the git `user.*` values come from the recorded git with the deny-list variables removed, with `--includes`, `--get-all` and `-C` set to the session repository. A `HOME=` or `GIT_CONFIG_GLOBAL=` word in front of the CLI cannot hide a name.
- **Switches.** The CLI's own checks never read `CALMER_GUARD`, `CALMER_SECRETS` or the switch file; only the hooks do. The three Calmer variables in front of any verb are denied, and the preview digest binds `bound.home`.
- **Identity.** `%an %ae %cn %ce` stay the authority over `GIT_AUTHOR_*` and `GIT_COMMITTER_*`. The per-commit check also requires `%G?` of `N`, `+0000` dates and allowed trailers only, and prints amend commands with `git -C <worktree>` and no `cd`. Rejected: Calmer rewriting commits, because `send --apply` pushes exactly what the preview showed.
- **Pushes.** `send --apply` runs the push range and the push scan over exactly the commits it pushes before any push. A plain push is denied by the git common dir of a managed clone and by the push URL identity held for the `fork` remote, so a second clone is caught. On Codex, where a failed hook lets a call through, one `forbidden` prefix rule covers `calmer contribute send --apply`, which is exact because the CLI accepts `--apply <id>` only directly after `send`.
- **Question size.** The native question holds the diff, every commit message, every changed path and the branch name; one that does not fit `askTextMax` or `askLinesMax` is denied with copy item (35) and goes to the terminal path, where the diff prints through the `\u` escaper.

## Maintainer side

No CI means nothing to approve. The maintainer fetches the head, runs `npm run check` in a plain worktree and merges with `npm run merge -- N`. Contributor records are never trusted. Outside pull requests that touch lock or hook code are owner-merged: the owner-merge list carries `core/authority/**`, `assets/guard/**`, `assets/contracts/clients.json`, the launcher and the plugin hooks, plus the contribute core and assets as outbound-text controls. An outside contribution is not checked by `prefix`, and the maintainer archives its OpenSpec change after the merge.

New files for outsiders: `CONTRIBUTING.md` (about 80 lines), `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/{bug.yml,config.yml}`, `SECURITY.md`, `docs/contribute.md` (the user guide) and `docs/dev/outside-pull-requests.md` (the maintainer routine). The owner steps (D298) are to enable private vulnerability reporting and to keep pull request creation open and forking on; brakes if spam comes are `collaborators_only` and the cap on open pull requests.

## Surfaces

A skill flow like `drift`: about ten lines in `SKILL.md` (a handoff from `skill-surfaces`, with a CT test that only that section changed) and `references/contributing.md` of at most 120 lines, read only on request. One explicit-only slash: Claude `/calmer:contribute`, OMP `/calmer-contribute`, Codex skill `calmer-contribute` with `disable-model-invocation: true` as `split`. The surface files are generated by the generator of `skill-surfaces`; this change owns the `meta` of its command. The six copy texts are in the approved fixture and the README paragraph is written from them.

## Tests

The 14 offline scenarios use a fake upstream (a bare `upstream.git` and a bare `fork.git`), the fake gh handlers and a temporary `CALMER_HOME`: happy path with the upstream refs byte-identical, duplicate, issue only, security answer, write access, pull requests closed, fine-grained token, changes requested with a `pr round` preview and the round cap, closed unmerged, crash after the push, fork name taken, zero footprint and leak, seeded token and home path, and the real launchers denying the raw forms. Six mutants: scan skipped, `origin` instead of `fork`, `--head` without owner, a preview that writes, AI line dropped, a failed search read as clean. The hardening cases C124 to C127, C129, C170, C175, C177, C205, C213, C217, C218 and C222 and the mutants M23, M35, M59, M66, M70, M71, M78, M88, M98, M146 and M151 to M153 belong to this change.

The live proof needs a public throwaway upstream and a second GitHub account; the private sandbox cannot be forked. It is recorded, or recorded as `unavailable` with the reason. A skipped live proof is never green.

## Risks

- The largest slice; it touches the seams of the authority core, the launcher, drift, the gate and the posted-text engine. Mitigation: it reuses their rows and data and adds only fixtures and its own checks.
- A lock weakened by a stranger's pull request is the main supply-chain risk. Mitigation: the owner-merge list and one test of its completeness.
- A skipped or partial proof. Mitigation: a partial record gives a draft with a "Not run here" line.
