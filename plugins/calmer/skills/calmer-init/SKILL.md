---
name: calmer-init
description: "Choose Calmer's settings for your defaults, an organization or one repository. Use it when the user types $calmer:calmer-init."
disable-model-invocation: true
user-invocable: false
---

# calmer-init

The user calls this skill as `$calmer:calmer-init`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Follow the question rules of the calmer skill: ask with the client's own question tool, then run `calmer init` with the answers as flags.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
