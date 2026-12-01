# 0002. One composition root, and core never imports providers or clients

## Status

Accepted.

## Context

Calmer works with several clients and may work with several code hosts. If the logic in `core` imported a host or a client directly, every new host or client would change `core`, and a test could not replace them with a fake.

## Decision

`core` never imports `providers` or `clients`. Only the composition root and the dispatcher import all three. Commands do not import providers or clients; they receive what they need through ports. The test `tests/repo-rules/imports.test.mjs` enforces the rule.

## Consequences

- A new provider or client touches the composition root and its own folder, not `core`.
- Tests pass fake ports and never need a real host.
- Moving code between folders means checking the import test: a move that breaks the rule fails the test.
