import assert from "node:assert/strict";
import { test } from "node:test";
import { PROVIDER_FUNCTIONS, REF_KINDS, capabilityOf, checkProvider, checkSnapshot, providerCapabilities } from "../../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const HTTPS_LINK = /^https:\/\/\S+$/;

export const REF_SPECS = Object.freeze({
  commit: Object.freeze({ kind: "commit", sha: SHA }),
  file: Object.freeze({ kind: "file", sha: SHA, path: "src/a.mjs", line: 12 }),
  pr: Object.freeze({ kind: "pr", number: 7 }),
  issue: Object.freeze({ kind: "issue", number: 7 }),
});

const subjectOf = (spec) => String(spec.number ?? spec.sha);

export async function snapshotProblems(provider, ref) {
  return checkSnapshot(await capabilityOf(provider, "changeHost.snapshot")(ref));
}

async function refusesWithTypeError(refUrl, spec) {
  try {
    await refUrl(spec);
    return false;
  } catch (error) {
    return error instanceof TypeError;
  }
}

export async function refUrlProblems(provider) {
  const refUrl = capabilityOf(provider, "changeHost.refUrl");
  const problems = [];
  for (const kind of REF_KINDS) {
    const spec = REF_SPECS[kind];
    const link = await refUrl(spec);
    const named = typeof link === "string" && HTTPS_LINK.test(link) && link.includes(subjectOf(spec));
    if (!named) problems.push(`refUrl of kind ${kind} must be an https link that names ${subjectOf(spec)}, not ${JSON.stringify(link)}`);
  }
  if (!(await refusesWithTypeError(refUrl, { kind: "gist", number: 7 }))) problems.push("refUrl must refuse a kind that the port does not name with a TypeError");
  return problems;
}

export function runProviderContract(name, makeProvider, { ref, register = test } = {}) {
  if (typeof ref?.id !== "string") throw new TypeError(`${name}: runProviderContract needs a ref with a string id`);
  register(`${name}: the provider has the neutral shape`, () => {
    const provider = makeProvider();
    assert.deepEqual(checkProvider(provider), []);
    for (const fn of PROVIDER_FUNCTIONS) assert.equal(typeof provider[fn], "function", fn);
  });

  register(`${name}: guardPatterns is static and makes no host call`, () => {
    const provider = makeProvider();
    const first = provider.guardPatterns();
    assert.deepEqual(provider.guardPatterns(), first);
    const hostCalls = (provider.calls ?? []).filter((call) => call.name.startsWith("changeHost.") || call.name.startsWith("workItems."));
    assert.deepEqual(hostCalls, []);
  });

  register(`${name}: capabilities match the members it offers`, () => {
    const provider = makeProvider();
    const found = providerCapabilities(provider);
    assert.equal(found.has("change-host"), Boolean(provider.changeHost));
    assert.equal(found.has("work-items"), Boolean(provider.workItems));
  });

  register(`${name}: a snapshot of the reference holds every neutral key and only neutral words`, async () => {
    const provider = makeProvider();
    if (provider.changeHost === undefined) return assert.equal(capabilityOf(provider, "changeHost.snapshot"), undefined);
    assert.deepEqual(await snapshotProblems(provider, ref), []);
  });

  register(`${name}: refUrl builds a link of every kind that the port names and refuses another kind`, async () => {
    const provider = makeProvider();
    if (provider.changeHost === undefined) return assert.equal(capabilityOf(provider, "changeHost.refUrl"), undefined);
    assert.deepEqual(await refUrlProblems(provider), []);
  });
}
