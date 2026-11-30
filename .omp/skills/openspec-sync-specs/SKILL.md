---
name: openspec-sync-specs
description: Sync delta specs from an OpenSpec change to main specs. Use when the user wants to update main specs with changes from a delta spec, without archiving the change. Also use when the user says "openspec sync" or "opsx sync".
allowed-tools: Bash(openspec:*)
license: MIT
compatibility: Requires openspec CLI.
metadata:
  author: openspec
  version: "1.0"
  generatedBy: "1.14.1"
  internal: true
---

Main specs change only by archive.

This workflow is disabled in this repository. Do not sync delta specs, do not edit files under `openspec/specs/`, and do not run `openspec archive`.

Tell the user: "main specs change only by archive; archive the change with the guarded script: node tests/tools/openspec/cli.mjs archive <change>". Then stop.
