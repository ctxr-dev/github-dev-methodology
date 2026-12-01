---
name: calmer-work
description: "Claim a work key and open its locked worktree. Use it when the user types $calmer:calmer-work."
disable-model-invocation: true
user-invocable: false
---

# calmer-work

The user calls this skill as `$calmer:calmer-work`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer work <arguments>`: it claims the work key and opens its worktree.
- Do the work inside that worktree and never in the main checkout.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
