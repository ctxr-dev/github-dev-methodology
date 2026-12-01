---
name: calmer-doctor
description: "Check that Calmer works on this machine and say what to fix. Use it when the user types $calmer:calmer-doctor."
disable-model-invocation: true
user-invocable: false
---

# calmer-doctor

The user calls this skill as `$calmer:calmer-doctor`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer doctor <arguments>`.
- Print every table exactly as Calmer printed it, and never sum up a failing row.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
