---
description: "Check a pull request, ask its reviewers, wait for the review and answer it. Needs the GitHub tracker."
argument-hint: "<pull request number>"
---

Run the Calmer `pr` command for the user. What they typed: $ARGUMENTS

- Run `calmer pr check $ARGUMENTS` for the size, the title and the disclosure.
- Run `calmer pr request-reviews <pr>` and then `calmer pr watch <pr> --bounded 540`.
- When the watch says that a round is due, follow the review round loop of the calmer skill with `calmer pr read <pr>` and `calmer pr round <pr>`.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
This command needs the GitHub tracker: when this profile has none, say so and stop.
