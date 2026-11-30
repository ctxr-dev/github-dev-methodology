## Purpose

The minimal write fence B1 keeps one agent session from editing the main checkout or another session's worktree while Calmer leases are live: it names the tools and the targets that it denies, how it finds the main checkout, and whose worktree is the session's own.

## ADDED Requirements

### Requirement: Write fence: where it applies

The write fence SHALL apply on Claude and OMP only, and only while the repository has live leases and `permissions.write_fence` is on. On any other client or with no live lease it SHALL make no decision.

**Decisions**: D108

#### Scenario: No live lease, no fence
- **GIVEN** a repository with no live lease
- **WHEN** an Edit aims at the main checkout
- **THEN** the fence makes no decision

#### Scenario: Codex has no fence
- **GIVEN** a Codex session in a repository with live leases
- **WHEN** an Edit aims at another lease's worktree
- **THEN** the fence makes no decision

### Requirement: Write fence: what it denies

The fence SHALL deny Edit and Write, and Bash `git stash`, `git reset` and `git checkout`, aimed at the main checkout or at another lease's worktree, and its message SHALL name `calmer work`. `rm -rf node_modules` and `rm -rf` of a folder below a worktree root are not matched.

**Decisions**: D108, D216

#### Scenario: A write to the main checkout is denied
- **GIVEN** live leases and a session working in its own leased worktree
- **WHEN** it writes a file in the main checkout
- **THEN** the fence denies the call and the message names `calmer work`

### Requirement: Write fence: the main checkout is git-dir equal to common-dir

The fence SHALL take a path for the main checkout when its absolute git-dir equals its common-dir, never by a path prefix. It SHALL resolve each target file's own toplevel with `git -C <dirname> rev-parse`, walking up for a new file, so a nested native worktree such as `.claude/worktrees/x` under the main path is not the main checkout.

**Decisions**: D146, D148

#### Scenario: A nested worktree is not the main checkout
- **GIVEN** a native worktree below the main checkout's path
- **WHEN** an Edit aims at a file in it
- **THEN** the fence does not treat the target as the main checkout

### Requirement: Write fence: the hook resolves the repository from the payload

The fence SHALL resolve the repository from the payload's `cwd` and the tool's target path, never from the hook process's working directory.

**Decisions**: D147, D150

#### Scenario: A subagent's cwd decides
- **GIVEN** a hook process started in another folder
- **WHEN** a payload carries the `cwd` of a leased worktree
- **THEN** the fence judges the target against that worktree

### Requirement: Write fence: the session's own worktree is allowed

The session's own lease worktree and the worktrees of its subagents (the same root session) SHALL be allowed. A payload whose `session_id` differs from the head lease holder's SHALL be denied with "another session holds this worktree: run `calmer adopt`". The scoped commit and push locks SHALL make the same session check.

**Decisions**: D072, D108, D148

#### Scenario: Another session's worktree is denied
- **GIVEN** a lease held by session A
- **WHEN** session B edits a file in that worktree
- **THEN** the fence denies it with the `calmer adopt` message

#### Scenario: A subagent shares the root session
- **GIVEN** a subagent of the session that holds the lease
- **WHEN** it edits a file in the session's worktree
- **THEN** the fence allows it
