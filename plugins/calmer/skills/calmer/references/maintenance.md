# Maintenance commands

`calmer help --all` lists these commands. They are not part of daily work: run one only when the task needs it.

## Worktrees

- `calmer worktrees add <branch> [--key <key>] [--base <ref>]` opens a worktree for a branch. `calmer work` does this for a work key, so use `add` only for a branch that has no key.
- `calmer worktrees list` prints every worktree with its lease. Print the table exactly as printed.
- `calmer worktrees repair [<key>]` puts back what a worktree lost, such as a missing lock or a copied file. It reports what it did and what it left.

## Settings

- `calmer config explain <key>` shows the value that applies and the place that it comes from.
- `calmer config move <old> <new>` renames the settings of a repository whose remote moved. It prints a preview and moves nothing. Show the preview, and run it again with `--apply <preview-id>` only after the user agrees; the client asks once more at that call.
- `calmer config guard off` switches the locks off for a limited time. `calmer config guard on` switches both the locks and the secret checks back on. Only the user runs them, in their own terminal, and they refuse under a client. Never run them yourself.

## Doctor

- `calmer doctor --all` prints every row, the healthy ones too. Plain `calmer doctor` prints a table only for a warning or a failing row. Print either one exactly as printed.

## Iterations

- `calmer iterations extend --count <n> --project <project-url> [--field <name>]` adds iterations to a field of a GitHub project. It prints a preview and changes nothing. Show the preview, and run it again with `--apply <preview-id>` only after the user agrees; the client asks once more at that call.

## Stacks

- `calmer stack status <pr>` shows the stack that a pull request belongs to. It changes nothing.

## Secrets

- `calmer secrets scan <id>` checks a push that was too large to check. A denial names the id; this is the one switch-like command that you run yourself, and then you push again.
- `calmer secrets allow <id> [--days <n>]` allows one value that the user has looked at. Only the user runs it, in their own terminal.
- `calmer secrets off [--for <duration>]` switches the secret checks off for a limited time. Only the user runs it, in their own terminal, and it refuses under a client. Never run it yourself.

## Validate

- `calmer validate release` checks every release file of the Calmer repository. It is for work on Calmer itself.
