---
name: calmer-split
description: "Print a plan that splits a big change into pull requests that fit the size limit. Use it only when the user types $calmer:calmer-split or asks for it by name."
disable-model-invocation: true
user-invocable: false
---

# calmer-split

The user calls this skill as `$calmer:calmer-split`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer split <arguments>` and show the plan it prints.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
Run this only because the user asked for it by name.
