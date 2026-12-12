## Purpose

`calmer cleanup` removes merged worktrees and old state, and only after the user has seen exactly what goes. This capability defines the preview, the two confirmations, what counts as a candidate and as merged, the order of a prune with its pin, and the raw git forms that stay locked. The aim is that no commit and no unsaved file is lost by a cleanup.

## ADDED Requirements

### Requirement: Cleanup previews every candidate before it removes anything

`calmer cleanup [--only worktrees|state]` SHALL print a preview table with repo, branch, path, evidence, size, dirty and unpushed counts, lease and the reclaimable total, a per-repo checklist with exclusion, and a `preview-id`. `--only` SHALL limit the run to one of the two kinds.

**Decisions**: D003, D439

#### Scenario: A cleanup without apply changes nothing
- **GIVEN** two merged worktrees
- **WHEN** `calmer cleanup` runs without `--apply`
- **THEN** it prints the table and the `preview-id` and removes nothing

### Requirement: Apply needs two confirmations

`--apply <preview-id>` SHALL need two confirmations and never one: the agent asks the user in the conversation, and then the client hook asks natively, where Codex denies with a terminal instruction. There SHALL be no bulk apply without both.

**Decisions**: D003, D084

#### Scenario: Codex denies with a terminal instruction
- **GIVEN** a valid `preview-id` and a Codex session
- **WHEN** the agent runs `--apply <preview-id>`
- **THEN** the hook denies the call with the terminal instruction and nothing is removed

### Requirement: Apply recomputes and skips what changed

Apply SHALL recompute the candidates and refuse on a mismatch with the preview. It SHALL re-read each candidate's head sha, cleanliness, lease epoch and ignored files with their sizes, and skip any that changed. It SHALL remove a lease chain only if it is still a candidate. It SHALL list partial failures with a retry command and exit non-zero.

**Decisions**: D003, D1043

#### Scenario: A candidate that changed is skipped
- **GIVEN** a previewed worktree that gets a new commit before apply
- **WHEN** `--apply <preview-id>` runs
- **THEN** that worktree is skipped, the others are removed and the exit code is non-zero

#### Scenario: A changed candidate set is refused
- **GIVEN** a preview and a new merged worktree that appeared after it
- **WHEN** `--apply <preview-id>` runs
- **THEN** it refuses on the mismatch

#### Scenario: An ignored file that appeared after the preview is skipped
- **GIVEN** a previewed worktree that gets an ignored `.env` file before apply
- **WHEN** `--apply <preview-id>` runs
- **THEN** that worktree is skipped with "it changed after the preview", the file stays and the exit code is non-zero

#### Scenario: A chain that was taken again is skipped
- **GIVEN** a previewed lease chain whose key is taken with `calmer work` before apply
- **WHEN** `--apply <preview-id>` runs
- **THEN** no record of the chain is removed, the chain is skipped with "it changed after the preview" and the exit code is non-zero

### Requirement: Only worktrees with the Calmer lock reason are candidates

Only a worktree that carries the Calmer lock reason, or a released worktree that Calmer made (see the next requirement), SHALL be a candidate, and unknown SHALL mean keep. A foreign worktree SHALL be untouched.

**Decisions**: D003, D076

#### Scenario: A foreign worktree stays
- **GIVEN** a merged worktree with no Calmer lock reason
- **WHEN** cleanup computes its candidates
- **THEN** it is not a candidate

### Requirement: A released worktree that Calmer made is a candidate

A released worktree SHALL be a candidate when it has no lock, its lease head is `released`, it has the branch of the lease checked out, and it lies under a Calmer worktree folder of the repository, the one in use or the legacy `worktrees` folder of the Calmer home. Every other rule of cleanup SHALL apply to it unchanged. A worktree locked by another tool, without a lease, with a held lease, outside those folders or on another branch SHALL be kept.

**Decisions**: D062, D068, D921, D1046

#### Scenario: A released worktree is removed after the pin
- **GIVEN** a merged worktree that Calmer made, released with `calmer release`, with no unsaved file
- **WHEN** `calmer cleanup` previews and the user confirms twice
- **THEN** the preview lists it as a candidate with its lease `released@<epoch>`, the unpushed commits are pinned, and the worktree and the branch are removed

#### Scenario: A released worktree in the legacy folder stays a candidate
- **GIVEN** a merged, released worktree in the legacy `worktrees` folder of the Calmer home and a recorded `worktrees.root` elsewhere
- **WHEN** `calmer cleanup` computes its candidates
- **THEN** the worktree is a candidate, and a worktree outside both folders is kept

#### Scenario: A released worktree with unsaved work stays
- **GIVEN** a released worktree with an untracked file, or with commits that are not merged, or on another branch than its lease
- **WHEN** cleanup computes its candidates
- **THEN** it is kept with the reason

### Requirement: Merged means the tip equals the merged head or the content is in the default branch

"Merged" SHALL mean that the local tip equals the merged head sha of the PR, or that the content is already in origin's default branch by `git merge-tree`. Commits added after a squash SHALL keep the worktree, and an `enqueued` merge SHALL NOT be merged.

**Decisions**: D003, D119

#### Scenario: A commit after the squash keeps the worktree
- **GIVEN** a squash-merged PR and a local commit added after the merge
- **WHEN** cleanup computes its candidates
- **THEN** the worktree is not a candidate

#### Scenario: An enqueued merge is not merged
- **GIVEN** a PR whose merge is `enqueued`
- **WHEN** cleanup computes its candidates
- **THEN** the worktree is not a candidate

### Requirement: Ignored files are summarised in the confirmation

The confirmation SHALL summarise ignored files by directory and size, because git deletes them silently.

**Decisions**: D003

#### Scenario: A build folder is shown
- **GIVEN** a candidate with an ignored `node_modules` folder
- **WHEN** the preview is printed
- **THEN** it lists the folder with its size

### Requirement: A prune takes the pruning epoch first and relocks on failure

Prune SHALL take a `pruning` epoch by compare-and-swap on the head epoch first, and losing SHALL mean that `adopt` or `work` won, so the candidate is skipped. Then it SHALL pin, unlock, remove and delete the branch, in that order. On any failure it SHALL relock the worktree and write the previous state back.

**Decisions**: D119, D222

#### Scenario: Prune racing adopt
- **GIVEN** a candidate that `adopt` takes at the same moment
- **WHEN** prune tries to take the `pruning` epoch
- **THEN** the compare-and-swap loses, the candidate is skipped and the lease stays held

#### Scenario: A failed removal relocks
- **GIVEN** a candidate whose removal fails after the unlock
- **WHEN** prune handles the failure
- **THEN** the worktree is locked again and the previous state is written back

### Requirement: Cleanup never forces and has no all-merged flag

Cleanup SHALL never use `-f` on a dirty tree. The flag `--all-merged` SHALL NOT exist, and a test SHALL reject it.

**Decisions**: D003

#### Scenario: The flag is rejected
- **GIVEN** the cleanup command
- **WHEN** it is run with `--all-merged`
- **THEN** it exits with a usage error and removes nothing

### Requirement: A pin is a unique ref created before the branch is deleted

A pin SHALL be a unique local ref `refs/calmer/pruned/<branch>/<UTC>-<sha7>`, never pushed, created with an old-value check (it must not exist) and verified first. Only then SHALL `git branch -D` run, because squash-merged branches cannot pass `-d`; otherwise the branch SHALL be kept. A later prune of a resurrected branch name SHALL never overwrite an earlier pin, and `a` and `a/b` SHALL never collide.

**Decisions**: D119, D285

#### Scenario: A resurrected name keeps the earlier pin
- **GIVEN** a pin for branch `a` and a new prune of a new branch `a`
- **WHEN** the second pin is created
- **THEN** it is a different ref and the first pin is unchanged

#### Scenario: The branch is kept when the pin fails
- **GIVEN** a pin that cannot be created or verified
- **WHEN** prune runs
- **THEN** the branch is not deleted

### Requirement: The raw forms of removal stay locked

The raw equivalents of removing a worktree, `git worktree remove -f -f` and `rm -rf` of its root, SHALL ask through the hook. `git reset --hard` and `git clean -f` in the session's own tree SHALL follow the commit answer. A raw `git branch -D` of a leased branch SHALL be denied by the hook unless a pin of its tip exists.

**Decisions**: D216, D271, D285

#### Scenario: A raw branch delete without a pin is denied
- **GIVEN** a leased branch with no pin of its tip
- **WHEN** a session runs `git branch -D` on it
- **THEN** the hook denies the call

### Requirement: Calmer's own git calls run without hooks and fsmonitor

Calmer's own inspection and cleanup git calls SHALL run with `-c core.hooksPath=/dev/null -c core.fsmonitor=false`.

**Decisions**: D626

#### Scenario: A repository hook does not run during inspection
- **GIVEN** a worktree whose repository has a hook that writes a marker file
- **WHEN** cleanup inspects it
- **THEN** the marker file is not written

### Requirement: Calmer's own git calls count untracked files whatever the user configures

Calmer's own git calls SHALL run with `-c status.showUntrackedFiles=normal`, so that the dirty check of cleanup, the list of ignored folders in the preview and the status that `git worktree remove` runs count untracked files even when the user has set `status.showUntrackedFiles=no`.

**Decisions**: D626, D920

#### Scenario: A person who hides untracked files keeps an unsaved file
- **GIVEN** a merged worktree with an untracked file and `status.showUntrackedFiles=no` in the repository config
- **WHEN** `calmer cleanup` previews and applies
- **THEN** the worktree is kept as dirty and the file is not removed

### Requirement: Cleanup of state removes a chain only after thirty days

`cleanup --only state` SHALL remove a lease chain only when its worktree, branch and lease have been gone 30 days, counted from the later of the release and the first preview that saw it gone. That preview SHALL write a marker file in the chain folder, and apply SHALL never write one. It SHALL rename the state file of the request budget aside when `doctor` says that it is damaged. Both SHALL happen after a preview.

**Decisions**: D439, D068, D1044

#### Scenario: A young chain stays
- **GIVEN** a released chain released 35 days ago, whose worktree and branch were removed 1 day ago
- **WHEN** `cleanup --only state` previews
- **THEN** the chain is not in the preview, and a marker records the time of that preview

#### Scenario: The chain goes after thirty days
- **GIVEN** a marker written by a preview 30 days ago for a chain that is still gone
- **WHEN** `cleanup --only state` previews and applies
- **THEN** the chain records and the marker are removed

### Requirement: State cleanup keeps the last record of a pruned branch

When the branch of a released chain has a pin under `refs/calmer/pruned`, state cleanup SHALL remove every record of that chain except the last one, also when the pin was made for an earlier key of the same branch name. A chain that keeps only its last record SHALL NOT be a candidate again. A chain whose branch has no pin SHALL be removed whole.

**Decisions**: D1045, D285

#### Scenario: A squash-merged key stays refused
- **GIVEN** a key whose branch was pruned with a pin and whose chain state cleanup has cut down
- **WHEN** `work` asks for that key again
- **THEN** it refuses with the message that the key was already merged and is never resurrected
