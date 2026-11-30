---
name: openspec-archive-change
description: Archive a completed OpenSpec change in the experimental workflow. Use when the user wants to finalize and archive a change after implementation is complete. Also use when the user says "openspec archive" or "opsx archive".
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.14.1"
  internal: true
---

Archive a completed change through the guarded script.

Main specs change only by archive, and the guarded script is the only archive path.

**Input**: a change name. If it is omitted, infer it from the conversation; if it is still ambiguous, run `openspec list --json` and ask which active change to archive.

**Steps**

1. Select the change and announce: "Using change: <name>".

2. From the repository root, run:
   ```bash
   node tests/tools/openspec/cli.mjs archive "<name>"
   ```
   Wait for it to finish. The script runs every check and archives the change and writes its receipt only when they pass.

3. Report the script's output. If it exits non-zero, nothing was archived: show the message, fix what it names in the change, and run the script again.

**Guardrails**
- Never run `openspec archive`, and never pass `--skip-specs` or `--no-validate`.
- Never move a change folder with `mv`.
- Never run `/opsx:sync` or the `openspec-sync-specs` workflow, and never edit files under `openspec/specs/` by hand.
- Never work around a refusal of the script.
