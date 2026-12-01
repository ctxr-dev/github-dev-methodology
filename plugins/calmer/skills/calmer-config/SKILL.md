---
name: calmer-config
description: "Read and change Calmer settings. Use it when the user types $calmer:calmer-config."
disable-model-invocation: true
user-invocable: false
---

# calmer-config

The user calls this skill as `$calmer:calmer-config`; a name without the `calmer:` prefix does not load it. What they typed after the name is the arguments.

- Run `calmer config <arguments>`: `explain` shows the value that applies and where it comes from, `set` and `unset` change one setting after a preview, and `move` renames the settings of a repository.
- Run `calmer config --help` for the exact form.

Follow the `calmer` skill. Print tables, previews and doctor output exactly as Calmer printed them, and never sum them up.
