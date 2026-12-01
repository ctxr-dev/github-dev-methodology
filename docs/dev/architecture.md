# Architecture

This page is for people who change Calmer. It shows how the code is split and the one rule that keeps the split clean.

## The parts

All code of the plugin lives in `plugins/calmer/skills/calmer/scripts`:

- `core/` holds the rules and the logic that do not depend on a host or on a client: the ports, the config, the secret checks, the doctor and the prose checks.
- `providers/` holds one adapter for each code host. GitHub is the only one now.
- `clients/` holds what is specific to Claude Code, Codex and OMP.
- `commands/` holds one file for each `calmer` command. A command file exports `meta` (its description, its surfaces and what it needs) and a `run` function.
- `plugins/calmer/skills/calmer/scripts/bootstrap.mjs` is the composition root. It builds the real ports, the registry of providers and the lazy transport.
- `plugins/calmer/skills/calmer/scripts/calmer.mjs` is the dispatcher. It reads the command line, picks the command and runs it.

## The module rule

`core` never imports `providers` or `clients`. Only the composition root and the dispatcher import all three. Commands do not import providers or clients either: they get what they need through the ports that the composition root passes in.

The test `tests/repo-rules/imports.test.mjs` enforces the rule. If a change breaks it, the test fails and names the file and the import.

## Ports

Code in `core` talks to the outside world only through ports, so a test can pass a fake instead of the real thing. The shapes of the ports are in `plugins/calmer/skills/calmer/scripts/core/ports.mjs`. The real ports are built once, in the composition root.

## Where a new piece goes

- A new command is one file in `commands/` with its `meta`. `calmer validate release` checks that every command has a surface, or says `surfaces: none`.
- A new doctor check is `core/doctor-checks/<id>.mjs`, which exports `doctorChecks(ports)` and returns lines with an `id`, a `level` (ok, warn or fail) and a `message`.
- A new release check is `commands/validate-release/<id>.mjs`, which exports `checks`. Each check has a `name` and a `run` function that returns a list of problems; an empty list means that the check is clean.
- An error that a user should see as one line is listed in `USER_FACING_ERRORS` in `plugins/calmer/skills/calmer/scripts/core/output.mjs`.

## Rules for the code

- No dependencies. Node.js 22.22.3 or newer, as ES modules, tested with `node:test`.
- No comments in the code. Names and structure carry the meaning.
- No file longer than 300 lines.
- Write the failing test first.
