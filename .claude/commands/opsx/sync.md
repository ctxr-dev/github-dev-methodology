---
name: "OPSX: Sync"
description: "Sync delta specs from a change to main specs"
allowed-tools: Bash(openspec:*)
category: "Workflow"
tags: ["workflow", "specs", "experimental"]
---

Main specs change only by archive.

This workflow is disabled in this repository. Do not sync delta specs, do not edit files under `openspec/specs/`, and do not run `openspec archive`.

Tell the user: "main specs change only by archive; archive the change with the guarded script: node tests/tools/openspec/cli.mjs archive <change>". Then stop.
