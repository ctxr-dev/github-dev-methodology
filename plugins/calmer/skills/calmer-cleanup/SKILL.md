---
name: calmer-cleanup
description: "Preview and remove merged worktrees and old lease state. Use it when the user types $calmer:calmer-cleanup."
disable-model-invocation: true
user-invocable: false
---

# calmer-cleanup

The user calls this skill as `$calmer:calmer-cleanup`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer cleanup` first: it only prints a preview.
- Show the preview exactly as printed, and run `calmer cleanup --apply <preview-id>` only after the user agrees.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
