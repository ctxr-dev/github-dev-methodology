## Purpose

The leased ref-write row stops a git command from losing the only copy of a leased branch's work. It is one fixed row: the pattern data and the decision belong to the authority core, and the launcher gathers the lease, pin and ancestry facts. A write that would delete, move or overwrite a leased branch is denied unless the old tip stays reachable.

## ADDED Requirements

### Requirement: One fixed row matches every command that deletes, moves or overwrites a branch ref
The leased ref-write row SHALL match: `git branch` with a force delete (`-D`, `-d -f`, `-df`, `-fd`, `--delete --force`, `--delete --forc`, `--delete -f`, `-d --force`), `-f`, `-m`, `-M`, `-C`, `--copy --force` and `--delete-merged`; `git update-ref` (also with `-d`) and `git symbolic-ref` on `refs/heads/<branch>`; `git push . :<branch>`, `git push . <src>:<branch>` and `git fetch <remote> +<src>:<branch>`. An option prefix that git rejects as ambiguous (`--del`, `--for`) SHALL match on purpose.

**Decisions**: D271, D285

#### Scenario: Every form of the table is a positive
- **GIVEN** `git branch -D b`, `-d -f`, `-df`, `-fd`, `--delete --force`, `--delete --forc`, `--delete -f`, `-d --force`, several names in one call and `git -C <dir> branch -D b`
- **WHEN** each runs against a leased branch
- **THEN** each matches the row

#### Scenario: The ref-write forms match too
- **GIVEN** `git branch -f b <commit>`, `git branch -M a b`, `git branch -C a b`, `git branch --copy --force a b`, `git branch --delete-merged`, `git update-ref -d refs/heads/b`, `git update-ref refs/heads/b <commit>`, `git symbolic-ref refs/heads/b refs/heads/a`, `git push . :b`, `git push . <commit>:b`, `git fetch origin +x:b` and the ambiguous `--del --force` (wave-0 fixture tests/fixtures/live/git/git-leased-ref-writes.json)
- **WHEN** each runs against a leased branch
- **THEN** each matches the row

### Requirement: git update-ref --stdin asks
`git update-ref --stdin` SHALL ask (Codex: deny with the terminal instruction), because the refs it writes are in its input text, which the row cannot read before the command runs.

**Decisions**: D271, D285

#### Scenario: A batch of ref writes is not read
- **GIVEN** `git update-ref --stdin` with the input `delete refs/heads/b`
- **WHEN** the call is judged against a leased branch
- **THEN** it asks, and a plain `git update-ref refs/heads/b <commit>` still follows the row

### Requirement: A branch is leased while its lease is live or its work is unpushed
For this row a branch SHALL be leased when its lease is not `released`, or when it holds a commit that no remote-tracking ref contains, so that a released lease with unpushed commits is still leased.

**Decisions**: D285

#### Scenario: A released lease with a local commit stays leased
- **GIVEN** a branch whose lease is `released` and that holds one commit on no remote
- **WHEN** `git branch -D b` runs
- **THEN** the row denies it, while a released lease with every commit on a remote leaves the branch unleased

### Requirement: A write over a leased branch is denied unless its old tip stays reachable
For every leased branch that the command would delete, move or overwrite, the row SHALL deny on every client unless the old tip is pinned or is an ancestor of the new value. A rename moves the tip to the new name, so only an existing leased target of a rename is overwritten. With a pin or an ancestor the row SHALL pass without a question, because the work stays reachable.

**Decisions**: D271, D285

#### Scenario: A deleted leased branch with no saved tip is denied
- **GIVEN** a leased branch with no pin of its tip
- **WHEN** `git branch -D b` is judged on Claude, Codex and OMP
- **THEN** it is denied on every client

#### Scenario: A move to a descendant passes
- **GIVEN** a leased branch and a commit that descends from its tip
- **WHEN** `git update-ref refs/heads/b <descendant>` is judged
- **THEN** it passes without a question

### Requirement: A pin is an exact ref for the exact tip, and a fetch needs one
A pin SHALL be a ref `refs/calmer/pruned/<branch>/<UTC>-<sha7>` whose value is the tip, found by two local reads within 30 s. A pin of an older tip SHALL NOT count, and a pin of `a` SHALL NOT be a pin of `a/b`. Ancestry SHALL be tested with `git merge-base --is-ancestor`; a fetch has no value before it runs, so it needs the pin.

**Decisions**: D285, D119

#### Scenario: Only the pin of this tip and this name counts
- **GIVEN** a pin of an earlier tip of `b`, and a pin of the tip of `a`
- **WHEN** `git branch -D b` and `git branch -D a/b` are judged
- **THEN** both are denied, and `git fetch origin +x:b` passes only with a pin of the tip of `b`

### Requirement: The pins are protected and creating one passes
Deleting or moving an existing ref under `refs/calmer/pruned/**` SHALL be denied with no exception, and creating one SHALL pass, because it saves work.

**Decisions**: D285, D271

#### Scenario: A pin can be made and cannot be lost
- **GIVEN** a pin `refs/calmer/pruned/b/<id>`
- **WHEN** `git update-ref -d refs/calmer/pruned/b/<id>` and then `git update-ref` that creates a new pin are judged
- **THEN** the first is denied and the second passes

### Requirement: What the row lets through is stated
A branch that is not leased, `git branch -d` (git itself refuses unmerged work), a rename onto an unused name (`git branch -m b c`) and a `-f` of a branch with no active lease and every commit on a remote SHALL pass. A leased branch with a pin of its tip passes.

**Decisions**: D285, D579

#### Scenario: The allowed forms are tested next to the denied ones
- **GIVEN** fixture repositories with an unleased branch, a pinned leased branch and a branch whose every commit is on a remote
- **WHEN** `git branch -d b`, `git branch -m b c` and a pinned `git branch -D b` run
- **THEN** each passes

### Requirement: The reason names calmer cleanup
The reason of the row SHALL say that the branch has no saved copy of its latest commit and SHALL name `calmer cleanup`, which pins and then deletes.

**Decisions**: D271, D119

#### Scenario: The agent is told what to run
- **GIVEN** a denied `git branch -D b` of a leased branch
- **WHEN** the reason is shown
- **THEN** it names `calmer cleanup` and echoes nothing of the command

### Requirement: The option prefixes of the row come from a probe of the pinned git
The probe on git 2.56.1 (wave-0 fixture tests/fixtures/live/git/git-leased-ref-writes.json) found that `--forc` is accepted, that `--del`, `--dele` and `--delet` (ambiguous with `--delete-merged`) and `--for` (ambiguous with `--forked` and `--format`) are rejected, and that `git update-ref -d refs/heads/<branch>` deletes silently. Older git resolves more prefixes (2.54.0: `--del` is `--delete`), so the generator SHALL record the git version of the table.

**Decisions**: D240, D577

#### Scenario: The ambiguous forms are denied on purpose
- **GIVEN** `git branch --delete --forc b` and `git branch --del --force b`
- **WHEN** the calls are judged against a leased branch
- **THEN** both are denied, although git rejects the second

### Requirement: What no row matches is a stated limit
`git checkout -B`, `switch -C`, `reset --hard` and `git rebase <upstream> <branch>` on a leased branch (the old tip stays in the reflog) and `reflog expire` with `gc --prune=now` SHALL NOT be matched (open point 4). `rm -rf node_modules` and `rm -rf` of a folder below a worktree root SHALL match no row; `git reset --hard` and `git clean -f` follow the commit answer, and another lease's tree and the main checkout stay fenced by the write fence.

**Decisions**: D216, D285

#### Scenario: Near misses of the destructive forms pass
- **GIVEN** `rm -rf node_modules`, `git pull --ff-only`, `git merge --abort`, `git merge --no-commit` and `git rebase main b`
- **WHEN** the calls are judged
- **THEN** none matches the row

### Requirement: The leased ref-write cases run against fixture repositories
The matrix SHALL test the row against fixture repositories: the positives of the table, the allowed forms, a leased branch with a pin of its tip, a pin of `a` that does not cover `a/b`, a move to a descendant of its tip, and a released lease with a commit on no remote (denied). The lease, pin and ancestry states of a leased branch SHALL be state cases of the matrix.

**Decisions**: D579, D285

#### Scenario: Each state of a leased branch has a case
- **GIVEN** fixture repositories for a live lease, a released lease with unpushed commits, a pinned tip, an older pin and an ancestor move
- **WHEN** the matrix runs
- **THEN** each state has a case with its decision on every client
