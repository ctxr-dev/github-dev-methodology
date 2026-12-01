# Contributing back to Calmer

`calmer contribute` guides a user who hit a problem in Calmer itself to a pull request or an issue on the Calmer project. Every public step is a preview first, and nothing is pushed or opened without the user's yes.

## When to run it

- Only when the user asks, or after the user says yes to "send a fix" that follows a drift report, or when a `calmer doctor` line mentions it.
- Never start it on your own, and never offer it twice in one session.
- When a Calmer command fails, offer only the report, never the whole flow.

## The forms

- `calmer contribute [--from-drift <id>] [--distinct <n>]` starts from a drift report that Calmer already redacted.
- `calmer contribute start` makes a local clone and a worktree. Nothing is public yet.
- `calmer contribute send [--issue-only] [--apply <id>]` prints a preview of the issue or the pull request. Show it exactly as printed. Run it with `--apply <id>` only after the user agrees.

The user's own repositories are never touched. The text that is posted is checked like any other posted text, and it carries a line that says an agent helped.
