## Why

The README is the owner's install manual and the first place a user learns what Calmer writes and what it cannot stop. If it drifts from the code, the user trusts a promise the product does not keep. The developer docs have the same duty for contributors. Both must be short enough to read, in plain language, and checked against the repository.

## What Changes

Wave 4, slice D (README, install pages, developer docs). It adds two capabilities:

- `docs/readme`: the README and its one page per client, the install and uninstall commands, the verify step, the residue list, the token section, the honest limit, and the generated "What Calmer writes" table.
- `docs/developer`: the architecture and module rule, the ports tip, the provider and config-key how-tos, the sandbox, the release runbook and the ADRs.

It owns the README, the install pages, six developer pages, the ADR folder and the frozen approved-copy file.

## Impact

- Needs `status-context-split`, `selfheal-drift`, `doctor` and `skill-surfaces`, so that every command and file it cites exists.
- The approved-copy file is handed from `core-seams` to this change.
- The ledger, its history folder, `docs/contribute.md` and `docs/dev/outside-pull-requests.md` are not part of this change.
