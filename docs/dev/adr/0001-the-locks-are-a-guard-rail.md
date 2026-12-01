# 0001. The locks are a guard rail, and the server is the barrier

## Status

Accepted.

## Context

Calmer's hooks read the text of a command before a client runs it. A program that an agent writes and runs can do things that the text does not show, so no lock that reads text can stop a determined agent.

## Decision

Calmer calls its locks a guard rail, not a security boundary. The barrier against an agent that gets past the hooks is on GitHub's side: a separate agent token with no merge, admin or default-branch write, and rulesets that require a pull request and the checks. The README says this first in its honest-limit section, and it lists every known limit.

## Consequences

- The README carries a limit list, and the docs guard fails when a listed limit is missing. The list is in `tests/fixtures/docs/limits.json`.
- A new lock may be added without claiming more than it does.
- A limit that a later change closes is removed from the list in the same change.

The decision ledger is in `docs/decisions.md`.
