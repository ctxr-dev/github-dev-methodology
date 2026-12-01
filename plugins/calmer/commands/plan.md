---
description: "Turn an approved plan into GitHub issues. Needs the GitHub tracker."
argument-hint: "<plan file or text>"
---

Run the Calmer `plan` command for the user. What they typed: $ARGUMENTS

- Hold the short grill of the calmer skill first: at most 5 questions, one at a time; the answers become decision lines under the epic's Decision log.
- Write the manifest from the plan and the answers, run `calmer plan sync <manifest> --dry-run` and show what it printed.
- Run `calmer plan sync <manifest>` only after the user agrees.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
This command needs the GitHub tracker: when this profile has none, say so and stop.
