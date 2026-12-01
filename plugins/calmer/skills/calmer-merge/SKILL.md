---
name: calmer-merge
description: "Merge one pull request that is ready, and print what the merge was based on. Needs the GitHub tracker. Use it when the user types $calmer:calmer-merge."
disable-model-invocation: true
user-invocable: false
---

# calmer-merge

The user calls this skill as `$calmer:calmer-merge`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer merge <arguments>` and show what it printed.
- When a hook denies it, follow the denial rule of the calmer skill: say so, give the user the command for a terminal and stop.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
This command needs the GitHub tracker: when this profile has none, say so and stop.
