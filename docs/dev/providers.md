# Add a provider

A provider is the adapter between Calmer and a code host. GitHub is the only provider now. Its adapter is `plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs`.

## Steps

1. Write the adapter in a new folder `providers/<host>/` under `plugins/calmer/skills/calmer/scripts`. It must export the object that `checkProvider` in `plugins/calmer/skills/calmer/scripts/core/ports.mjs` accepts.
2. Register it in `productionRegistry()` in `plugins/calmer/skills/calmer/scripts/bootstrap.mjs`. Only the composition root imports providers, because `core` never imports `providers` (see the architecture page).
3. Add a test file that runs the adapter contract suite against your adapter, the way `tests/change-host/change-host.test.mjs` does for GitHub:

```js
runProviderContract("<host> adapter", makeProvider);
```

4. Run the suite. It is the check that names what is missing: every method and result field that your adapter lacks is reported by name. Fix them until the suite passes.

## The adapter contract suite

The suite is `runProviderContract` in `tests/seams/lib/provider-contract.mjs`. It takes a name for the run and a function that makes a provider, and it runs the same checks against every adapter. A provider that passes it works with every command, because the commands only see the shape that the suite checks.

Do not add host-specific rules to a command. If a command needs something that the contract does not offer, extend the contract and the suite first, then change the GitHub adapter and your adapter to match.
