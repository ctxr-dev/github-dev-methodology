# Add a config key or an init question

Calmer keeps every setting and every init question in one registry, so the questions, the settings and the docs cannot drift apart. A new config key or a new init question needs three things, in this order:

1. A registry row. Add it to the file of its topic in `plugins/calmer/skills/calmer/assets/registry/`, for example the file for pull requests. The row names the key and what it accepts.
2. Its copy file. The copy file holds the words that the user reads for that key or question. It lives in `plugins/calmer/skills/calmer/assets/registry/copy/`, next to the files of the other questions. Write it in plain language for a reader who knows none of Calmer's terms.
3. A regenerated key catalog. Run `npm run gen`. It rewrites `tests/fixtures/config/keys-catalog.md` from the registry. Commit the result with your change.

## If you stop after the row

A row with no copy file has no words to show, and the key catalog still lists the old keys. The copy file and the regenerated catalog come next: do not open the pull request before both are in it.

## Checks

- `npm run gen` is the only way to change `tests/fixtures/config/keys-catalog.md`. Do not edit it by hand.
- The generator that writes it is `tests/tools/gen/keys-catalog.mjs`.
- `npm test` fails when the catalog in the repository differs from what the generator writes.
