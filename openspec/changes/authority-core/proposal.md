## Why

The hook locks of Calmer v2 (rev 45 of the plan, section 6) are the part of the product that decides whether an agent may commit, push, take a pull request step, merge or touch the files that hold the locks. They read the text of a call and the payload of a tool on three clients. A weak tokenizer, a path guard that misses a word, a missing vanished-settings rule or a preview that the user did not see would each let a habitual yes answer for a lock that the user set to `never`. This change turns that section into binding requirements, with every rule, every stated limit and every price written down.

## What Changes

- The tokenizer and the unwrapper: quotes, wrappers to depth 8, heredocs, message-flag values, option clusters and prefixes, the one-simple-command rule, unknown first words, aliases, unreadable words (capability `locks/tokenizer`).
- The always-deny rows that deny on every client and never ask (capability `locks/always-deny`).
- The protected-path guard with its one resolver, the reader list, the working-file carve-out, the directory-change rule and the exemption of the real CLI (capability `locks/protected-paths`).
- The decision function, the lock table of commit, push, pull request, merge and auto-merge, the scoped conditions and the lock matrix with its oracle (capability `locks/matrix`).
- The preview gate for every `--apply <id>` (capability `locks/preview-gate`).
- The leased ref-write row with its pins (capability `locks/leased-refs`).
- The vanished-settings rule and the sentinel (capability `locks/vanished-state`).
- The fixed ask rows: self-protection, client lifecycle, nested clients, launch environment, remote refs, outside code (capability `locks/self-protection`).
- The neutral send forms that the outbound guard scans (capability `locks/send-class`).

## Capabilities

### New Capabilities

- `locks/tokenizer`: how a tool call becomes words, unwrapped text and one verdict on whether it is one simple command.
- `locks/always-deny`: the forms that an agent never does, in any posture.
- `locks/protected-paths`: the paths that no shell command, interpreter text or file tool may touch unasked.
- `locks/matrix`: the decision function, the lock rows and the test matrix.
- `locks/preview-gate`: the hook's check of a stored preview before an apply.
- `locks/leased-refs`: the row that stops the loss of a leased branch's work.
- `locks/vanished-state`: what the hook does when the sentinel names a home with no settings.
- `locks/self-protection`: the fixed asks that protect the locks themselves.
- `locks/send-class`: the neutral forms that mark a call as able to carry text out.

### Modified Capabilities

None.

## Impact

- Code: `core/authority` (tokenize, unwrap, protected, decide, patterns-git, preview-gate) and the data files in `assets/guard`, including the generated `git-options.json` and the hand-written `remote-refs.json`.
- Tests: `tests/authority` (the oracle and its expander) and the generator `tests/tools/gen/git-options.mjs`.
- Needs: `rename-skeleton`, `core-seams` and `secrets-core`. The launcher, the write fence and the Codex rules file, owned by other changes, consume this change's data and decisions.
- The locks are a guard rail and not a wall. The README and `doctor` state the limits that the specs name.
