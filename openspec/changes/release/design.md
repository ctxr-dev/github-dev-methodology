## Context

This change holds wave 5 of the plan: sections 15 to 18. It is run by Main, on the dev machine, after every slice of waves 0 to 4 is merged and archived. Nothing here is built by a slice; the files it owns are the release evidence, the integrity list, the changelog, the two marketplace entries and the release sinks and checks of the plugin.

## Decisions

### Release order

1. Integrate, review and secure on this machine: `npm run check`, `npm run check:matrix`, `e2e:live`, `e2e:clients`, `npm run evals` and the `skills-exclusion` guard, each writing its section of one record. Then the local reviewer pass and Gate 2, an OMP security review of the full repository.
2. Merge: push `feat/v2`, open the PR with no reviewer, merge with squash through `npm run merge -- <pr>`; the owner merges when the PR changes the gate tooling.
3. The owner renames the repository in the browser; the agent updates the remote, verifies the redirect and moves the state with `npm run dev:calmer -- config move`. Then tag `v2.0.0`, which never moves.
4. Publish with `publish.yml`, a re-runnable `workflow_dispatch` by npm trusted publishing.
5. The owner installs v2 from the README and `doctor` is green. Only then the cleanup starts.

### Evidence and trust

- One record, `evidence/release.json`, with the sections `check`, `matrix`, `e2e-live`, `e2e-clients` and `evals`, for the fingerprint of the release tree. `npm run record -- --release` writes it from the verified record, so no call names a home path.
- `plugins/calmer/integrity.json` holds the sha256 of every other file of the plugin folder. It is written by a release tool, because it describes a release and a slice PR must not regenerate it. It is a tripwire for accidents and partial updates, not integrity protection, because it sits in the folder it describes.
- `release.yml` runs once per tag and only verifies: version sync, the integrity list, a non-empty `## [2.0.0]` changelog section and the record against the tag's tree. A runner never writes a record.
- The GitHub release is created with `gh release create --verify-tag`, only after both rulesets are read and found active with no bypass actor.

### Publish

- `publish.yml` has `permissions: {contents: read, id-token: write}`, runs in the `npm` environment (only `v*` tags and the owner's review), and uses no token.
- It packs with `npm pack --ignore-scripts`, compares the file list and each sha256 with the matrix record, and publishes exactly that tarball with `--ignore-scripts`. Every `uses:` is pinned to a commit SHA; `inputs.tag` goes through an environment variable and is checked against a plain version tag first.
- The agent's token has no Actions, Administration or Deployments permission, so the owner dispatches the workflow and approves the deployment in the browser.

### Owner steps (section 18)

The owner does: Docker (1a), the agent token and its own `gh` settings folder (1d), the OMP restarts and terminal runs (1b, 1e), the Codex upgrade (1) and `claude setup-token` (2), private vulnerability reporting (2a), the optional second-account proof (2b), the rename (2c), npm trusted publishing, the `npm` environment and two rulesets (3), `calmer.dev` (4), the install (6), the checks with the agent (7), native questions during cleanup (8), the `-D` commands (9), the final yes (10) and the optional leftovers (11). Steps 0, 0a, 0b and 1c are reads and merges.

### Residue inventory

Found by a read-only survey on 2026-11-25. The found column is a starting point; the agent re-reads each row at run time.

|#|Where|Action|Clean means|
|---|---|---|---|
|M1|Machine: old home, empty folders only|empty check, delete from outside|folder absent|
|M2|Claude: plugin, marketplace, settings, caches|uninstall, marketplace remove|no entry, no folder|
|M3|Codex: config blocks, caches|remove, marketplace remove|no block, no folder|
|M4|OMP: marketplace, plugin entries, link, caches|uninstall at the first self-install|none left|
|M5|Machine: zshrc comment, `gh` extension stack|left to the owner|allowlisted, or removed on the owner's word|
|M6|Machine: records of past sessions|never touched|excluded and listed|
|R1|This repo: local branch of merged PR #8|proof, then the owner's command|branch absent|
|R2|This repo: stale remote-tracking ref|`git fetch --prune`, API delete|only `main` remains|
|T1-T3|TradingTune: folder, AGENTS.md block, lane notes|PR deletes or rewrites|no marker, no v1 term|
|T4-T5|TradingTune: worktree rule, readme and rule links|PR rewrites for Calmer|no `gdm`, no v1 URL|
|T6|TradingTune: dated plan record|left|allowlisted|
|T7|TradingTune: gitignore lines for worktrees|removed after the last legacy worktree|lines gone or a listed worktree needs them|
|T8|TradingTune: remote branches of merged PRs|API delete|only `main` and open-PR branches|
|T9|TradingTune: eight legacy worktrees|remove only clean and merged|owner decision on record for each rest|
|T10|TradingTune: nested repos|not touched|none to clean|
|U1-U3|ctxr-dev: folder, AGENTS.md block, readme bullet|PR deletes or rewrites|absent, no marker, no v1 URL|
|U4|ctxr-dev: untracked command pages and workflow|edit in place, originals in the snapshot folder|no v1 link|
|U5|ctxr-dev: dated plan record|left|allowlisted|
|U6, U8|ctxr-dev: not v1 residue|kept|none to clean|
|U7|ctxr-dev: nested repos with old names|never touched, listed|allowlisted|

### Residue audit

Sweep (read-only search whose output equals the allowlist, so the allowlist can only shrink), git state of the three repos, fresh clone of each consumer, alignment with v2 (`calmer doctor`, `calmer config explain`, `calmer status`) and a record of row, outcome and evidence that the owner closes with a yes. A blocked row keeps the release open.

### Rollbacks (documented in `docs/dev/release.md`)

Rename breaks installs: the old name redirects, re-point the marketplace ref to the tag. Publish fails or is wrong: run `publish.yml` again; deprecate a wrong version and publish a patch; tags never move. Uninstall leaves residue: compare the snapshots. A wrong consumer PR: revert it. A wrong in-place edit: restore from the snapshot folder. A row that cannot be cleaned: list it with the blocker and keep the release open.

### Deferred (section 17)

Never: full MCP server, TUI, own database as truth, two-way tracker sync and the other items in the spec. v2.1: the metrics store, stack writes, the merge of the user's own green PR by the Solo autopilot (D238), `triage` and the rest of the section 17 list. v2.2: read-only MCP and the knowledge store. Not taken: generated `CODEOWNERS`, a scheduled dataset-refresh PR, `doctor --online`. Later: `notify.command` and the others.

## Risks

- The release depends on facts that only the live run shows (Codex hooks, token limits, trusted publisher). The spec makes each a gate: an unproven client or a skipped proof is never green.
- The cleanup edits files outside this repository. It stays safe through snapshots, restore copies, one PR per repo, native questions under the v2 locks and the rule that the agent never works around the user's git guard.
- The release record and the integrity list exist only in the release PR, because a slice PR never writes them. `validate release` therefore reports no problem on a tree that has neither file, and a release PR that forgets them passes the local checks. `release.yml` is the gate at the tag: `integrity.mjs --integrity` exits 1 when the list is missing or differs, and `integrity.mjs --record` exits 3 when the record is missing from the tree. Task 1.9 names both files.
- The Claude catalog pins `ref` to the tag and holds no `sha`, because a commit cannot contain its own sha and a `sha` added after the tag would name a new commit that the tag does not. The tag cannot move once the owner's ruleset stops updates and deletions of `v*` tags, and task 3.3 reads that ruleset before the agent tags, so the pin is as strong as a sha. `validate release` checks the `ref` against the package version.
