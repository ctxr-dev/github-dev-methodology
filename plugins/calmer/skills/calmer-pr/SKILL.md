---
name: calmer-pr
description: "Check a pull request, ask its reviewers, wait for the review and answer it. Needs the GitHub tracker. Use it when the user types $calmer:calmer-pr."
disable-model-invocation: true
user-invocable: false
---

# calmer-pr

The user calls this skill as `$calmer:calmer-pr`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer pr check <arguments>` for the size, the title and the disclosure.
- Run `calmer pr request-reviews <pr>` and then `calmer pr watch <pr> --bounded 540`.
- When the watch says that a round is due, follow the review round loop of the calmer skill with `calmer pr read <pr>` and `calmer pr round <pr>`.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
This command needs the GitHub tracker: when this profile has none, say so and stop.
