---
name: calmer-contribute
description: "Guide a fix or an issue for Calmer itself back to its project, with a preview at every public step. Use it only when the user types $calmer:calmer-contribute or asks for it by name."
disable-model-invocation: true
user-invocable: false
---

# calmer-contribute

The user calls this skill as `$calmer:calmer-contribute`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer contribute <arguments>`.
- Never start it unasked and never offer it twice in one session.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
Run this only because the user asked for it by name.
