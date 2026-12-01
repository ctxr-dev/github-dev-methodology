import assert from "node:assert/strict";
import { test } from "node:test";
import { PROVIDER_FUNCTIONS, checkProvider, providerCapabilities } from "../../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

export function runProviderContract(name, makeProvider) {
  test(`${name}: the provider has the neutral shape`, () => {
    const provider = makeProvider();
    assert.deepEqual(checkProvider(provider), []);
    for (const fn of PROVIDER_FUNCTIONS) assert.equal(typeof provider[fn], "function", fn);
  });

  test(`${name}: guardPatterns is static and makes no host call`, () => {
    const provider = makeProvider();
    const first = provider.guardPatterns();
    assert.deepEqual(provider.guardPatterns(), first);
    const hostCalls = (provider.calls ?? []).filter((call) => call.name.startsWith("changeHost.") || call.name.startsWith("workItems."));
    assert.deepEqual(hostCalls, []);
  });

  test(`${name}: capabilities match the members it offers`, () => {
    const provider = makeProvider();
    const found = providerCapabilities(provider);
    assert.equal(found.has("change-host"), Boolean(provider.changeHost));
    assert.equal(found.has("work-items"), Boolean(provider.workItems));
  });
}
