---
description: "Turn an approved plan manifest into GitHub issues. Needs the GitHub tracker."
argument-hint: "<manifest>"
---

Run the Calmer `plan` command for the user. What they typed: $ARGUMENTS

- Hold the short grill of the calmer skill first: ask what the plan covers and what it leaves out, one question at a time.
- Write the manifest, run `calmer plan sync <manifest> --dry-run`, show the result, and run `calmer plan sync $ARGUMENTS` only after the user agrees.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
This command needs the GitHub tracker: when this profile has none, say so and stop.
