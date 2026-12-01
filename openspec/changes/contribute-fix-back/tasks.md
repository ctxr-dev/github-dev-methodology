## 1. Upstream port and GitHub adapter

- [x] 1.1 Write the failing tests for the `Upstream` port stub and the fake gh handlers `forks`, `pulls-cross`, `search` and `repo-policy`
- [x] 1.2 Implement the GitHub side of the port in `providers/github/upstream.mjs` with `contracts/contribute.json` and `assets/documents/contribute-fix-back/ct-*.graphql`, through the request layer
- [x] 1.3 Implement the repository policy read (`viewerPermission`, `pullRequestCreationPolicy`, `hasPullRequestsEnabled`, `viewerCanCreateIssues`) and the web hand-off for a fine-grained token
- [x] 1.4 Implement fork readiness, the `parent` check, the push to `fork` and the cross-fork pull request with `head` `user:branch`
- [x] 1.5 Implement the read-back by list endpoints and the record of the number right after the POST

## 2. Contribute core

- [x] 2.1 Write the failing tests for the flow, bundle, secret scan, identity, preview and send modules in `core/contribute`
- [x] 2.2 Implement entry, preflight, the safety question, the duplicate check and the fix or issue decision
- [x] 2.3 Implement the evidence bundle as a typed allowlist, with DR's redactor and `assertSendable` and no pattern list of its own
- [x] 2.4 Implement the managed clone, the noreply identity in the clone's local config, the worktree, the lease and the contributor mode of `bootstrap:check`
- [x] 2.5 Implement the red and green proof on clean exports and the draft with a "Not run here" line
- [x] 2.6 Implement the private-strings check with its inputs from the account database and the recorded git, and one implementation for `send`, `pr round` and the outbound scan
- [x] 2.7 Implement the per-commit identity, signing, date and trailer checks with the amend commands that name the worktree
- [x] 2.8 Implement the preview and `--apply` through the shared preview with the `contribute-send` kind, the digest inputs and `bound.home`
- [x] 2.9 Implement `commands/contribute.mjs`: `contribute`, `start`, `send`, `--from-drift`, `--distinct` and the single apply form

## 3. Texts and templates

- [x] 3.1 Add the rule set `contribution` data, the pull request, issue and copy texts in `assets/contribute`, and the six copy texts for the approved fixture
- [x] 3.2 Write `.github/PULL_REQUEST_TEMPLATE.md` and `.github/ISSUE_TEMPLATE/{bug.yml,config.yml}` and lint them with the same rules
- [x] 3.3 Write the `## Contribute` section of `SKILL.md`, `references/contributing.md` (at most 120 lines) and the `meta` of the command. Done: the section is nine lines of `SKILL.md` and `references/contributing.md` is 60 lines; `tests/contribute/skill-section.test.mjs` passes ("the reference stays within its cap", "the Contribute section of SKILL.md is about ten lines", "the section carries the six rules of the flow", "the reference names the three forms and the apply rule", "the reference uses the approved copy asset and never a copy of its words") and `tests/contribute/surfaces.test.mjs` passes ("the command meta declares all three surfaces and the description of the generated files", with the three slash and skill surfaces naming the same three forms); verified on the tree of `feat/v2` at `ea91953`.

## 4. Locks and hooks

- [x] 4.1 Add the contribute fixtures to the generic-ask row and the `--apply` row, and the plain-push deny by git common dir and by remote identity (cases C124, C170, C205)
- [x] 4.2 Add the Codex `forbidden` prefix rule fixture, the apply-form cases and the outbound private-strings cases (C127, C177, C217, C218, C222). Done: the Codex fixture is `tests/init/codex-rules.test.mjs` ("the rules file holds a forbidden prefix rule for calmer contribute send --apply in its short and long forms", "no rule forbids the preview, the start or the issue-only forms of contribute", and the real Codex parser test); C127 is that fixture plus `tests/contribute/send-apply.test.mjs` ("a terminal under a client binary is refused with the needs-you text and writes nothing") and `tests/dev/bootstrap-ancestor.test.mjs` (client process names); C177 is `tests/contribute/command.test.mjs` ("C177: the apply flag is read only as --apply <id> directly after send, and every other form is a usage failure that prints the usage line", exit 64 for `--apply=<id>`, `send --issue-only --apply <id>` and `--apply` after another flag) and `tests/contribute/send-apply.test.mjs` ("C177: a terminal whose environment shows a client is refused even when no client binary is an ancestor, as a reparented child is", which needed the `deps.client` check in `core/contribute/apply.mjs`); C217 is `tests/outcomes/pr-round-contribute.test.mjs` (the seven `C217:` tests); C218 is `tests/contribute/flow.test.mjs` ("a yes or unsure answer gives the private report only and makes no search and no write") with `tests/contribute/entry.test.mjs` ("a hit in the report text stops the flow and names the kind and the place, not the string"); C222 is `tests/launcher/upstream-guard.test.mjs`, `upstream-guard-targets.test.mjs` and `upstream-guard-outbound.test.mjs` (the `C222:` tests, with the `repositories/<id>` and node-id forms).
- [x] 4.3 Add the owner-merge entries test for `core/contribute/**` and `assets/contribute/**` (C121)

## 5. Tests and proof

- [ ] 5.1 Write the 14 offline scenarios in `e2e/contribute` and `tests/contribute` against the fake upstream, with the footprint helper and the leak test
- [ ] 5.2 Write the 6 mutants and the hardening cases C124 to C127, C129, C170, C175, C177, C205, C213, C217, C218 and C222
- [ ] 5.3 Run the live proof with a public throwaway upstream and a second account, or record it as not run with the reason

## 6. Maintainer side

- [x] 6.1 Write `CONTRIBUTING.md`, `SECURITY.md`, `docs/contribute.md` and `docs/dev/outside-pull-requests.md`
- [ ] 6.2 Ask the owner to enable private vulnerability reporting and to keep pull request creation open and forking on
