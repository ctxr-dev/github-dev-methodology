---
name: openspec-bulk-archive-change
description: Archive multiple completed OpenSpec changes at once. Use when archiving several parallel changes. Also use for a plural archive request - "openspec bulk-archive", "opsx bulk-archive", "openspec archive all", or "openspec archive these changes".
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.14.1"
  internal: true
---

Archive several completed changes through the guarded script, one at a time.

Main specs change only by archive, and the guarded script is the only archive path.

**Input**: the change names. If they are omitted, run `openspec list --json` and ask which active changes to archive.

**Steps**

1. List the selected changes in archive order: a change comes after every change in its `needs` list in `openspec/ownership/<id>.json`.

2. For each change in that order, run this from the repository root and wait for it before the next one:
   ```bash
   node tests/tools/openspec/cli.mjs archive "<name>"
   ```

3. After each successful archive, commit `openspec/` before the next one: the script refuses a tree with uncommitted changes under `openspec/`.

4. Stop at the first non-zero exit. Report the script's message and archive nothing further.

5. Summarize which changes were archived and which were refused, with the reason.

**Guardrails**
- Never run `openspec archive`, and never pass `--skip-specs` or `--no-validate`.
- Never move a change folder with `mv`.
- Never run `/opsx:sync` or the `openspec-sync-specs` workflow, and never edit files under `openspec/specs/` by hand.
- Never work around a refusal of the script.
