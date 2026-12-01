---
description: "Merge one pull request that is ready, and print what the merge was based on. Needs the GitHub tracker."
argument-hint: "<pull request number>"
---

Run the Calmer `merge` command for the user. What they typed: $ARGUMENTS

- Run `calmer merge $ARGUMENTS` and show what it printed.
- When a hook denies it, follow the denial rule of the calmer skill: say so, give the user the command for a terminal and stop.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
This command needs the GitHub tracker: when this profile has none, say so and stop.
