## Why

The guard `ledger` fails on a requirement of more than 500 characters without its Decisions line (D1087). Three amend changes that edit the capabilities of `process-tooling` held requirements longer than that, and the first fix shortened them by dropping obligations. An amend change is MODIFIED-only, so the obligations that do not fit in one requirement have to be ADDED by the change that owns the capability. `process-tooling` owns `process/dev-bootstrap`, `process/flow` and `process/guards-text`, and it is archived, so this change opens it again for those additions.

## What changes

- ADDED `process/dev-bootstrap`: the second token read never fails the check, warns once and states the limit, prints nothing when it has nothing to warn about, and `bootstrap:check` prints no token. They were clauses of the requirement "Bootstrap check reads the token class twice" in `amend-bootstrap-default-login`, which keeps the two reads and the first read.
- ADDED `process/flow`: the agent token is fine-grained and narrow, and the owner's admin login in the default folder is a stated limit. They were clauses of the requirement "The barrier against the agent is on the server" in `amend-flow-token-reach`, which keeps the README statement of the credential reach.
- ADDED `process/guards-text`: a branch names its change by the longest ownership id, a branch that names no change fails, a branch name is a type and a name, and an ownership branch changes only ownership files. They were clauses of the requirement "A branch stays inside the prefixes of its change" in `amend-prefix-guard-names`, which keeps the path check, the generator copy and the rename rule.

## Capabilities

`process/dev-bootstrap`, `process/flow` and `process/guards-text` (added requirements).

## Impact

- No behaviour changes: every clause already holds in the amend changes and in the code. The text only moves to requirements of at most 500 characters.
- The pull request of this change and the pull requests of the three amend changes land together; the amend changes keep their fingerprints because the main requirement texts do not change.
