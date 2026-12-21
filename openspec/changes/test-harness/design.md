## Context

Section 13 of the plan sets seven test layers. Only the unit, offline e2e and mutation layers run in `npm run check`. The others start real clients, real models or the real GitHub API, so they run by hand on the owner's machine and write their own section of the evidence record.

| Layer | Command | In `check` |
|---|---|---|
| Unit | `npm test` | yes |
| Offline e2e | `npm run e2e` | yes |
| Client proofs | `npm run e2e:clients` | no (needs the client binaries) |
| Live | `npm run e2e:live` | no |
| Evals | `npm run evals` | no (manual) |
| Mutation | `npm run mutate` | yes |
| Platform matrix | `npm run check:matrix` | no (own section of the record) |

## Sandbox isolation recipe

- The environment is built from scratch: a temp `HOME` (client configuration folders live under it), `GIT_CONFIG_GLOBAL`, `GIT_CONFIG_NOSYSTEM`, `GH_CONFIG_DIR`, no inherited `GH_TOKEN` or `GITHUB_TOKEN`, a sandbox-only `insteadOf` for bare origins, and a pre-flight that `gh auth status` fails inside.
- No `HOME` value moves a sentinel. The helper makes a second temp folder that plays the account's home, writes the sentinel there and names a temp Calmer home inside it. Every in-process call gets that folder as a parameter. A client that the recipe starts runs the sandbox copy of the product.
- One builder, `tests/helpers/sandbox-copy.mjs`, makes the sandbox copy from the `git archive` export and the blob-id check of `check`. The copy differs from the export only in the home lookup of the launcher and of the node lookup module. A test requires this and fails on a third changed file. The shipped files ask the account database only (cases C94 and C238; mutant M3200).
- On the host, C94 and M3200 check only the lookup's answer. The process legs and the tarball e2e run in the Linux container legs, where the non-root account and its home belong to the container. On macOS every Calmer process that a leg spawns is the sandbox copy and no leg reads a real sentinel (D562, DD1 and DD2).
- Client proofs and evals start in the owner's terminal because they start real clients; the hook of a started client reads the sentinel in the account folder of the sandbox copy.

## Fake gh

A `gh` on PATH backed by a JSON world. It copies `gh api -i` exit and stdout semantics, rate-limit headers, secondary-limit injection, GraphQL partial errors and 304, and logs every invocation. This change owns the core and the first handlers; each later operation is a handler file `handlers/<op>.mjs` owned by the slice that adds it (work items: `createIssue`, `addBlockedBy`; reviewers: `requestReviewsByLogin`; change host: `mergeQueueEntry`, `/stacks`, thread reply and resolve, `rerun-failed-jobs`). Fixtures come from wave 0 recordings and are validated against the live schema dump.

## Footprint

The helper diffs the working tree and `.git` against an allowlist: worktree metadata, `refs/calmer/**`, objects, `config` worktree entries, and `.github/ISSUE_TEMPLATE/*` after a yes. The allowlist lists every state file of the home tree, and the README table "What Calmer writes" is generated from it. Three checks run after every scenario that pushes:

1. `refs/calmer/**` is never pushed: the bare origin lists no such ref and a unit test asserts that no code path puts it into a push refspec.
2. No Calmer name on a remote: a default-config run pushes and posts nothing containing "calmer", case-insensitive; a printed list of local-only places is the only allowance (`~/.calmer`, `refs/calmer/**`, the worktree lock reason, `.git/config`). A second run with the explicit `calmer-prefixed` card must push `calmer/…`, which proves the check can fail.
3. Nothing is written on a fresh install: a hook call with no sentinel leaves the home folder, its state folder and the sentinel absent.

## Live-guard

Fail closed. It wraps the real `gh`; in the Calmer repository it uses the agent's fine-grained token (no Administration permission) after the two token reads of `bootstrap:check`. The guard fences the calls and the rights of the token fence the rest.

1. An allowlist of exact call shapes, all pinned to `ctxr-dev/calmer-e2e-sandbox`; an unparseable call aborts.
2. Only node ids minted by earlier sandbox calls or read from a sandbox object may be used.
3. Every body, title and commit message is scanned for cross-repo references.
4. `orgs/<org>/*` endpoints, `GH_REPO`, `GH_HOST`, `--repo` and `-R` are checked against the sandbox.
5. Live tests run with PATH reduced to the shim directory and `node`; one test runs with PATH poisoned by a fake `gh`.
6. Startup negative control: a read of a foreign repo must abort before any live test starts, or the run exits 3.

Stated limit: a program that calls an absolute `gh`, `curl` or `git push` skips the shim, so Calmer's live tests never do.

## Risks

- A sandbox copy that drifts from the export hides a product bug; the builder test is the control.
- The ownership file of this change lists the prefix `tests/helpers/fake-gh.mjs`, while the plan puts the fake `gh` in the folder `tests/helpers/fake-gh/`; the folder is claimed here and by the handler files of `contribute-fix-back`.
