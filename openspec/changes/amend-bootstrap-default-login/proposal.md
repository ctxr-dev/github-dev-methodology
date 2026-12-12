## Why

The owner keeps the default `gh` login of this machine (the default settings folder and the keychain) as an admin account, because other projects need full access. The agent gets its own fine-grained token without Administration through `GH_CONFIG_DIR`. The second token read of `bootstrap:check` refused that machine, so the owner could not run the check without logging out of the account that other projects use. The owner decided on 2026-12-03 that the default login may stay, and that this is a stated limit: an agent that unsets `GH_CONFIG_DIR` or reads the keychain reaches the owner's admin login.

## What changes

- MODIFIED `process/dev-bootstrap`, requirement "Bootstrap check reads the token class twice": the first read (the agent's `gh`) still exits 1 unless it finds a fine-grained token that is refused the deploy keys list. The second read (without `GH_CONFIG_DIR`) no longer fails the check and prints one `warning:` line that states the limit. Those obligations are four ADDED requirements of this change in the same capability, because a requirement is at most 500 characters (D1087) and an amend change may add beside a MODIFIED requirement (D1093): the second read never fails the check, it warns once and states the limit, it prints nothing when it has nothing to warn about, and `bootstrap:check` prints no token.
- `tests/tools/dev/bootstrap.mjs`: `tokenProblems` returns the agent's problems only; the new exports `defaultLoginNotice` and `bootstrapNotices` make the second read and return the warning; `--check` prints the warning after the problems and exits on the problems alone.
- `tests/dev/bootstrap-token.test.mjs`: the default-login cases expect a warning and no problem; the agent cases are unchanged.

## Out of scope

- `e2e:live`, which calls `tokenProblems` and the new `defaultLoginNotice`: it follows in the change `e2e`.
- The README limit sentence, the `release` specs that quote it, the decision rows D468, D472 and D730, and the `doctor` read of the default folder. Their owners adopt the owner's decision.

## Impact

- `npm run bootstrap:check` exits 0 on a machine whose default `gh` login is an admin or classic login, and prints one warning line.
- Nothing is weaker for the agent's own token: the first read and its Administration probe are unchanged.
