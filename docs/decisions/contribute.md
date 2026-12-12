# Decisions: contribute

## Contributing fixes back to Calmer (owner 2026-11-26) — NEW capability, last implementation phase of v2.0.0

- **D291** `active` When a Calmer user hits a problem in Calmer itself (a bug, a drift report, a wrong rule) and wants to send a fix, Calmer guides them: it asks the user to fork or clone the upstream Calmer repo (`ctxr-dev/calmer`), fixes the problem in the user's own copy by Calmer's own methodology (worktree, lease, OpenSpec change, local gate, evidence), and opens a PR to the upstream repo with the evidence and a plain explanation, following Calmer's own best practices.
- **D292** `active` It is placed in the LAST implementation phase of v2.0.0. It supersedes "drift report filing helper in v2.1" where they overlap: the drift report becomes one input to this flow.
- **D293** `history` (superseded by D296) Research pending (ContributeBack).

## Contribute design (owner answers 2026-11-27; report: local://contribute-back.md) — resolves "Research pending (ContributeBack)"

- **D296** `active` Option B, the full flow:
  - `calmer contribute [--from-drift <id>] [--distinct <n>]`, `contribute start`, `contribute send [--issue-only] [--apply <id>]`;
  - a read-only preflight, a security question, and a duplicate check where a failed search means stop;
  - a fix only with a failing test and ≤ 400 lines / 20 files, else issue only;
  - a managed clone at `~/.calmer/clones/github.com/ctxr-dev/calmer` (origin = upstream) and a worktree + lease by Calmer's own method;
  - an allowlisted evidence bundle, red-on-base / green-on-head proof;
  - preview → `send --apply`: fork late, one push to `fork`, one PR (draft when the evidence is partial) or one issue; idempotent and resumable; never force-push;
  - after opening: `pr watch`/`pr round`; closed means silence.
  - Slice CT in wave 4, parallel to D/E/EV, with the prefixes and capabilities from the report; the plan impacts in report §7 are applied.
  - If wave 4 slips, cut the live proof and the `--from-drift` polish first; never cut the preview, the secret scan or the leak test.
- **D297** `active` Defaults:
  - the AI line is mandatory upstream (plus an `Assisted-by` trailer), and no agent `Signed-off-by`;
  - no CLA/DCO;
  - one optional explicit-only slash `/calmer:contribute` (`/calmer-contribute`, Codex skill `calmer-contribute`);
  - outside PRs touching lock/hook code are owner-merged (the extended owner-merge list from report §5).
- **D298** `active` Owner steps (at the end):
  - enable private vulnerability reporting on the Calmer repo;
  - the live proof needs a public throwaway upstream + a second GitHub account, otherwise it is recorded as not run with the reason.
- **D299** `active` The six copy texts are shown with the other init copy at final approval.

## Gate 1 twelfth pass (rev 40) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D541** `active` P12-O1, strengthened by mechanism. These rules are added to the word rule, which stays as the guard rail:
  - (1) The preview's `bound` gains `home`, the realpath of the home that wrote it, and that field is an input of the digest. `--apply` checks the digest the way the hook does, and refuses a preview whose `bound.home` is not its own home. The hook refuses an `--apply <id>` that has no preview in the hook's own home.
  - (2) The CLI's own checks never read `CALMER_GUARD` or `CALMER_SECRETS`: the push scan, `assertSendable` and the private-strings check. Only the hook honours the switches.
  - Legs:
    - a preview copied into a second home and applied with `CALMER_HOME` pointing at that home is refused;
    - `set -a; CALMER_SECRETS=off; node … contribute send --apply <id>` still runs the push scan and refuses a seeded token;
    - a preview regenerated in a second home gets a different id, which the hook refuses.
- **D542** `active` Pre-emptive fix for the item outbound held for pass 13, inferred, medium. The contribute private-strings check reads `$HOME` from the account database (`os.userInfo().homedir`, not the environment). It reads the git `user.*` values by running the recorded git with the l.202 deny-list variables removed from its environment (`GIT_CONFIG_*`, `HOME`, `XDG_CONFIG_HOME` and the others). So a `GIT_CONFIG_GLOBAL=` or `HOME=` word in front of the CLI cannot hide the real name, email or home path. Add one leg: with `HOME=/tmp/h` in front of the CLI, the check still finds the real home path and the real git email in a seeded diff.

## Gate 1 thirteenth pass (rev 41a) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D544** `active` Outbound passed. P12-O1 and P12-O2 are closed. Its low finding P13-O1 is accepted: one clause in l.414 says that `user.name` and `user.email` are read from the system and global files and from the local file of the repository that the session started in, never from the managed clone or a contribution worktree. The C125 fixture clone carries the local noreply identity.

## Gate 1 fifteenth pass (rev 43) (orchestrator decisions under the autonomous loop, 2026-11-30)

- **D560** `active` Outbound passed with no critical, high or medium finding. P14-O1, P14-O2 and the `HOME=` note are closed. Both lows are accepted:
  - P15-O1: one clause in l.734, acceptance item 18: "the commands that switch Calmer's checks off, run by a detached program, and the switch file in the folder that the sentinel names".
  - P15-O2: l.414 reads each identity with `--get-all`, so every file's value is a private string. Add one C125 leg: different identities in the global file and in the session-local file, and both are found.

## history §R, point 9: Plan readings that the decisions do not spell out

- **D584** `plan-reading` 9(j) **Contribute: readings of the design's plan impacts.** (1) The protected-path ask exempts the working files below a worktree and below a managed clone (§6): the plan text was silent, and without it every edit in a worktree under the home would ask. (2) The 375 stays, because `gh repo fork`, `gh issue create` and `contribute send --apply` are patterns of the generic-ask row and of the fixed `--apply` row; if the owner counts every verb as a row, B grows. (3) An outside contribution is not checked by `prefix` (no change names its branch); the owner-merge list carries the safety, and the maintainer archives its change after the merge. (4) The ten lines of `SKILL.md` and the generated surface files of `contribute` are CT's, written after D has merged, and the tests and documents of slice CT sit under `tests/contribute/**`, `e2e/contribute/**`, `docs/contribute.md`, `docs/dev/outside-pull-requests.md`, `CONTRIBUTING.md`, `SECURITY.md` and `.github/{PULL_REQUEST_TEMPLATE.md,ISSUE_TEMPLATE/**}`; the design names none of them, and the README paragraph stays with D. (5) The conversion gets a shard P11 for CT, and its change is `contribute-fix-back`. (6) The new reason value `maintainers` makes the `reason` enum 23 values. (7) The `contribute send` preview uses the same function, marker lines, body hash and client stamp as `pr round`, and a Codex user applies it in a terminal. (8) `contribute` is the 13th command and has all three surfaces, as the optional slash of the decision is taken as accepted. (9) The slip rule of "Contribute design" (cut the live proof and the `--from-drift` entry first; never the preview, the secret scan or the leak test) is the one exception to "there is no slip order" of §1, and DoD 16 allows the live proof as not run and the `--from-drift` entry as cut, never the other three. [Revision 14: the plan lettered this reading (h) a second time, after the `gh issue` number read of 9(h); the archive calls it 9(j) and the plan cites it so.]

## history §R, point 15: Plan rev 11 full review: what this plan reads

- **D639** `plan-reading` 15(h) **The upstream port.** `ctx.upstream` always targets `github.com/ctxr-dev/calmer` with the user's GitHub credentials, whatever the current repository, so a user with no credentials cannot `contribute` anywhere and `doctor` says so.

## Unavailable live and client steps (2026-12-02)

- **D745** `active` An unavailable `e2e:clients` or `e2e:live` step is reported as not run, never as passed, and it never makes a contribution record partial.

## Default gh login kept by the owner (2026-12-03)

- **D746** `active` The owner keeps an admin `gh` login in the default settings folder and the keychain for other projects. `bootstrap:check` and `e2e:live` print one warning that states the limit and do not refuse: an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches that login. The check of the agent's own token in `GH_CONFIG_DIR` is unchanged and stays strict: it fails on a classic or login token and on a token that passes the Administration-only call. See D472 and D730.

## Owner waiver of the PR review and the copy review (2026-12-04)

- **D747** `active` The owner does not review item by item. The 34 owner-merge pull requests that the PR review lists (`pr-review.md`) are accepted as merged: accepted risk 12 is closed by the owner waiver `all ok`. All 243 draft texts of the copy review (`copy-review.md`) are approved as written, except that the shorter texts that items 1 and 2 propose for the 400-character limit replace the long texts of approved items 69 and 70 in the code and in the approved copy. Items 1 to 243 are the approved items RV-1 to RV-243 of `tests/fixtures/copy/approved.md`.
- **D748** `active` The release pull request into the default branch is squash-merged with a clean message: the message has no `Co-authored-by` line with the placeholder name `x` and the placeholder address `a@b.c`.

## Specs follow the default login limit (2026-12-05)

- **D871** `active` The default gh login of D746 is stated the same way in every spec that mentions it. The requirement "The barrier against the agent is on the server" of `process/flow` says that the README names where the credential guarantee ends: the agent's `gh` settings folder and the environment are checked, and the default `gh` folder and the keychain are only warned about. The requirements "The agent's token is narrow and its settings folder is its own" and "An admin login in the default folder is a warning, not a refusal" of `release/sequence` keep the first token read strict and make the second read one warning that states the limit. The flow spec is amended by the change `amend-flow-token-reach`; the release delta is edited in the change `release`. D746 stays the decision; D871 only records that no spec may promise more than D746 does.

## Counts in the posted text are read against the record (2026-12-05)

- **D862** `active` The contribute `send` refuses a pull request whose free text states a count of tests or checks that the record does not hold. The free text is the `area`, `summary`, `wrong` and `changed` keys of the text file; an issue has no record, so its text is not read. A count is a number written directly beside one of the words tests, specs, checks, assertions, cases, scenarios, passed, passing, failed or failing, or after one of them with a colon or an equals sign. The record is the red and green lines of the proof and the step lines of the check record. Digits are compared without leading zeros, and the digits of the tree id never make a count true. Other numbers are the agent's own words and are not read. The requirement "The proof runs the changed tests on a clean base and a clean head" of `contribute/evidence` cites this row. See D296.

## Send forms of the secrets scan and the target reader (2026-12-05)

- **D858** `active` Three forms that the outbound scan and the target reader missed are closed, each in the safe direction. First, `gh issue close`, `gh issue reopen`, `gh pr close`, `gh pr reopen` and `gh pr merge` are class-1 sends: the text of `-c` and `--comment` (close and reopen only, because the flag is a bare flag of `gh pr review`), `--subject`, `-t`, `-b` and `--body` is scanned for secrets and, where a record exists, checked for private strings. The short flags of `merge` that take no value separate from a bundled body. Second, one exported reader of the repository flag reads `-R x`, `--repo x`, `--repo=x`, `-R=x` and the attached `-Rx`, and the upstream guard uses it instead of its own pattern. Third, a target whose owner or repo is a placeholder or a variable (`repos/{owner}/{repo}`, `repos/$VAR`) is not mapped to a repository, so while a record exists it counts as the upstream, as D480 says of any target the reader cannot map. The cost is one extra private-strings check on a call whose real target was an own repository. The specs are amended in the changes `secrets-controls` (requirement "The text of a close, reopen or merge is a class-1 text") and `contribute-fix-back` ("The target of a send is read from every form that names it"). See D457, D472 and D480.

## The client version comes from the adapter and no commit is stored (2026-12-05)

- **D864** `active` The evidence bundle holds the Calmer version and no commit hash, because an installed copy of Calmer carries no git data and a commit could never be filled. The client version in the bundle is the one that the client adapter reads from the environment of the command, and it is null when the adapter states none; the posted versions line then names the client as `unknown`. The requirement "The evidence bundle is a typed allowlist" of `contribute/evidence` says so, in the change `contribute-fix-back`. See D296.

## Contribute core, review round 1 (2026-12-05)

- **D792** `active` The flag that takes an existing clone is `contribute start --clone <path>`, as the code has it; the spec text `--clone-path` is renamed. Any other spelling is a usage failure and writes nothing. See D296 and D584.
- **D793** `active` `contribute send --apply` reads the preflight again. A stored pull request preview stops with the issue-only line before the fork and the push when the project has since closed its pull requests; a stored issue preview is still sent. See D296.
- **D794** `active` `contribute start` warns, and only warns, once for each open contribution, that is one whose record says `opened` and whose lease is still held. A merged, closed or handed-off contribution and one whose lease was released are not open, a restart of the same key does not warn about itself, and the exit code does not change. See D296.
- **D859** `active` A contribution that the maintainers closed unmerged keeps its folder, and `calmer cleanup` keeps it too, because cleanup never removes work that is not merged. The closing text CT-CLOSED says so and no longer promises that cleanup removes the folder. See D296.
- **D860** `active` A `contribute send` with the apply flag in a wrong form (`--apply=<id>`, `--apply` after another flag, or with no id) exits 2, the usage exit code of Calmer, and prints the usage line of copy item 54; the spec text that said exit 64 is changed. `--apply` is refused only in a terminal under a client binary. With no terminal it goes on to the apply, which the hook of the client gates, so that an agent can apply after the user said yes. See D451 and D458.
- **D861** `active` The `status` row of a contribution comes from its lease. The flow after `--apply` prints the pull request link and the command `pr watch --bounded` to run in the worktree, and it adds no row of its own and runs no watch; the spec text that said it adds a row and runs the watch is changed. `status` finds the pull request of the branch of the contribution also when it comes from a fork of the viewer, and never when a stranger made it. See D296.

## A private name of five or fewer characters is not found on its own (2026-12-05)

- **D910** `active` The private-strings check finds the user name, a git value, an owner, a repository name, a login, a team slug, the tracker hint, a config key and a lease key only as a whole token of at least six characters, and a private name of five or fewer characters is not found on its own. This is a stated limit: a shorter name would stop a contribution that holds only common words. A home path, a host, a pair of an owner and a repository and an address are kept whole and are found at any length. The requirement "A private name is found as a whole token of at least six characters" of `contribute/evidence` says so, in the change `contribute-fix-back`, and one test holds the boundary of five and six characters for every kind. See D318.

## The fork identity of a push (2026-12-05)

- **D856** `active` The identity of a remote URL in the remotes record (`state/scan/remotes/<repo-id>.json`, D457 N1) is lower case in its host, owner and repository. `urlIdentity` of `core/secrets/scanrecord.mjs` lower-cases the three parts, so the identity that git reports for a second clone of a fork equals the identity that was recorded, whatever the case of the URL: a fork that is recorded as `Alex/Calmer` is found when a push goes to `alex/calmer`. A record written before this change holds the original case, so a remote whose URL has capitals is read as `changed` once, gets the bare-URL rule of D457 and has its range scanned again. That is one wider scan after the upgrade, which is the safe direction. The change `secrets-controls` carries the function and the reader of the fork identities (`forkUrlIds`), and the change `launcher-clients-fence` supplies them to the hook.
- **D857** `active` While the guard is paused and the secrets check is on, the hook still denies a plain `git push` that the contribution rule denies while the guard is on: a push from a managed clone, or a push that targets a recorded fork by a remote name or by a URL, is answered with the named command `calmer contribute send --apply`. The pause lifts the locks of the user and does not lift the rule that the named command is the only way to a fork. The secrets-only decider judges the push before it scans any text, and it judges it also when no scan can run; a fact that cannot be read denies. When the guard and the secrets check are both paused every call is allowed, unchanged. The change `authority-core` carries the decider and the change `launcher-clients-fence` carries the hook.

## The offer after a drift report (2026-12-05)

- **D863** `active` The approved text CT-REPORT of the contribute copy is the last line of `calmer drift report <id>` after the command writes a report. It is read from `assets/contribute/copy.json`, so a user who has just read a drift report is told, in the approved words, that Calmer can also send a fix. A group that offers no report prints no offer. This is a stated limit: drift keeps no state of a session, so it cannot know that the offer was shown before, and the offer is printed on every report, however often the report is run. The offer sends nothing and starts nothing: every public step of the contribute flow stays a preview that needs the user's yes (D192). The requirement "Drift: filing upstream is the contribute flow" of `selfheal/drift`, in the change `selfheal-drift`, and the requirement "The six copy texts equal the approved fixture" of `contribute/evidence`, in the change `contribute-fix-back`, say so, and the contribute docs state the limit in plain words. See D291, D292.

## What "the contribute core never names GitHub" means (2026-12-05)

- **D911** `active` The rule that the contribute core never names GitHub is read as: it never calls GitHub. Every call to the host goes through `ctx.upstream`, so a repository with no origin remote can still contribute. In code the core names GitHub in four files: `core/contribute/clone.mjs` holds the form of the noreply commit address, `<id>+<login>@users.noreply.github.com`; `core/contribute/upstream-text.mjs` holds the `github.com` link forms and the sender words (`gh`, `curl`, `wget`, `mcp`) that the target reader parses; `core/contribute/body.mjs` holds the link to the page of the upstream repository; `core/contribute/private-strings.mjs` reads the config key `provider.github.hosts`, so that a host of the user is a private string. The core also names GitHub in the text that it shows the user, in `apply.mjs`, `preflight.mjs` and `send.mjs`, and `core/contribute/facts.mjs` reads the version of `gh` through the exec port for the evidence bundle. None of these is a call to a GitHub API. The requirement "ctx.upstream is a separate port for the Calmer repository" of `contribute/upstream`, in the change `contribute-fix-back`, says "never call GitHub" and cites this row, and the no-origin run of `compose-contribute` holds the rule. See D331, D318.
- **D1144** `active` The review of round 4 for contribute-fix-back (row L7, area ou) binds the sentences that the contribute code prints to the jargon-ban list of the approved copy. Four refusal lines used avoided words (the failed search line said the flow, the code host line said host, the unchecked commits line said secrets, and the pattern list line is approved as RV-1084), and only the six texts of `copy.json` were linted. A test now reads every sentence of `core/contribute` against the avoided words of the approved copy, apart from the instruction text for the agent in `start.mjs`, and each refusal line equals an item of the approved copy (RV-1082 to RV-1085). The fork line holds no avoided word once its values are filled in. Cites D299, D863.
- **D1166** `active` The review of round 4 for contribute-fix-back (row M7, area ou) states a limit and does not fix every unquoted path with a space in its last name. The bundle scrub (`core/contribute/bundle.mjs`) hides a path under the home to the end of its words, a path in quotes whole, and a path outside the home with a space in a folder name whole; a path outside the home with a space in its last name is hidden whole only when a line number, a closing bracket, or a file extension at the end of the line or before a colon, comma or semicolon closes it. An unquoted path that nothing closes cannot be told from the words after it (`then /opt/acme/bin ran`), and taking every word to the end of the line would remove the sentence around a path from the report, so the part of the last name after its space can stay in the failing output. The user reads the preview before the report is sent (D192). The sentence is in the README, in `calmer doctor` and in the approved copy (RV-1136) in the same words. See D910.
