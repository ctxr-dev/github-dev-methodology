---
name: calmer-plan
description: "Turn an approved plan manifest into GitHub issues. Needs the GitHub tracker. Use it when the user types $calmer:calmer-plan."
---

# calmer-plan

The user calls this skill as `$calmer:calmer-plan`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Hold the short grill of the calmer skill first: ask what the plan covers and what it leaves out, one question at a time.
- Write the manifest, run `calmer plan sync <manifest> --dry-run`, show the result, and run `calmer plan sync <arguments>` only after the user agrees.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
This command needs the GitHub tracker: when this profile has none, say so and stop.
