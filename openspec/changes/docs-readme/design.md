## Context

Slice D, wave 4. The README is the owner's install manual and is self-contained. It stays under 300 lines by linking one page per client, each under 300 lines. All docs follow simple language; the prose-claims gate checks every cited path and command.

## README and install pages

- Per client: the exact commands, the init walk-through with the three places (your defaults, organization, project), the home tree with the line that the home must not live on NFS or a cloud-synced folder, the line that Calmer needs the `ps` program and an account with an entry in the account database and a home folder, and the two switch commands with their stated limit.
- A section on a separate token for the agent and the sentence that `integrity.json` is a tripwire.
- The "What Calmer writes" table, generated from the footprint test; uninstalling leaves plain git and home files. Rows: the home tree (from the first `init` or `config set`), the sentinel (by `init` in a terminal, once), the user repository's `.git` (worktree metadata, lock reason, local-only `refs/calmer/pruned/*`), the user repository's files (nothing except issue templates after an explicit yes at Q2.3), client config (the Codex rules file after a preview and a yes), GitHub (only what a command of the active profile does) and the Calmer upstream (a fork, one push, one pull request or issue, only through `contribute send --apply`).
- The honest limit opens with what the locks are, a guard rail, and names the agent token and the rulesets as the barrier. It states the limits of the locks (Codex write above the input-size limit has no yes-path, a hung node lets file edits through, a file or ref that changes between check and command, other ways a program runs a command, another plugin's parallel result hook), the limits of the Codex locks (an untrusted hook skipped until it is trusted, with a warning at startup in the interactive CLI and none in `codex exec`, fail open on a hook error, tools that run no hook, the `workdir` of a shell call, no result masked), failed calls not masked on Claude Code and Codex, the unmasked copy of a large result on disk, Claude's `bypassPermissions` and `acceptEdits` getting a deny, the OMP `eval` cell and a later extension, switches in files or managed policy, and timing budgets that hold on a quiet machine only. It states the limits of secret masking (lookalike letters, invisible fillers, the blank Braille cell, the push scan's trust in local remote-tracking refs and cleared records, environment-only values), with GitHub push protection and `calmer secrets scan` as the cover.
- The verify step: ask the agent to run `calmer doctor` and show the output verbatim.
- Install and update use the GitHub tag `v<package version>` for every client (Codex `auto_update=false` with a pinned `ref`; OMP object-form pin naming the tag, `marketplace add` first because an install without it falls back to npm), with the npm path for the command line beside each client's command. Each client's uninstall command comes with the residue list for both install paths.
- The contribute paragraph is written from the six contribute texts that wave 1 freezes in the approved-copy file, so this change does not wait for the contribute change.

## Developer docs

- Architecture and the module rule (`core` never imports `providers` or `clients`), a ports tip of about 10 lines (parallel worktrees need different dev-server ports; Calmer allocates none; pinned by a docs-guard fixture), how to add a provider (adapter contract suite), how to add a config key or init question (registry row, its copy file, regenerate the key catalog), the sandbox repository (purpose, what tests may do, reset procedure, live-guard), the release runbook and the ADRs.

## Scope

`docs/**` except the ledger and its history, `docs/contribute.md` and `docs/dev/outside-pull-requests.md`.
