import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { BRANCHES_ONLY, buildContext, featuresOffMessage, hookContext, staticGuardPatterns } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { UPSTREAM_TARGET, createClientAdapter } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { createFakeUpstream } from "../helpers/fake-upstream.mjs";
import { SCRIPTS_DIR } from "./lib/tmp.mjs";

function registryOf(provider, extra = {}) {
  const created = [];
  const entry = { id: "fake", hosts: ["github.com"], hostsKey: "provider.github.hosts", trackerKinds: ["github"], guardPatterns: () => provider.guardPatterns(), create: (options) => (created.push(options), provider), ...extra };
  return { entry, registry: [entry], created };
}

const resolution = (overrides = {}) => ({ identity: { host: "github.com", owner: "o", repo: "r" }, profile: "full", tracker: { kind: "github" }, facts: {}, ...overrides });
const upstreamCalls = () => {
  const made = [];
  return { made, upstreamFactory: (options) => (made.push(options), createFakeUpstream()) };
};

test("the change host and the work-item store are chosen apart", () => {
  const { registry } = registryOf(createFakeProvider());
  const { upstreamFactory } = upstreamCalls();
  const other = buildContext({ resolution: resolution({ tracker: { kind: "other" } }), registry, upstreamFactory });
  assert.ok(other.changeHost);
  assert.equal(other.workItems, null);
  const github = buildContext({ resolution: resolution(), registry, upstreamFactory });
  assert.ok(github.changeHost && github.workItems);
});

test("on branches-only no provider is built and no probe or host call is made", () => {
  const provider = createFakeProvider();
  const { registry, created } = registryOf(provider);
  const ctx = buildContext({ resolution: resolution({ profile: BRANCHES_ONLY }), registry, upstreamFactory: upstreamCalls().upstreamFactory });
  assert.equal(ctx.changeHost, null);
  assert.deepEqual(ctx.probes(), []);
  assert.deepEqual(created, []);
  assert.deepEqual(provider.calls, []);
  assert.deepEqual(ctx.requires(["change-host"]), { active: false, inert: true, reason: "needs change-host" });
});

test("a key that requires work-items, merge-methods>1 or a client fact resolves by capability", () => {
  const { registry } = registryOf(createFakeProvider());
  const clients = [createClientAdapter("codex"), createClientAdapter("claude")];
  const ctx = buildContext({ resolution: resolution({ facts: { mergeMethods: 3 } }), registry, clients, detectedClient: "codex", upstreamFactory: upstreamCalls().upstreamFactory });
  assert.deepEqual(ctx.requires(["change-host", "work-items", "merge-methods>1", "codex"]), { active: true });
  assert.equal(ctx.requires(["claude"]).active, false);
  const single = buildContext({ resolution: resolution({ facts: { mergeMethods: 1 } }), registry, upstreamFactory: upstreamCalls().upstreamFactory });
  assert.equal(single.requires(["merge-methods>1"]).reason, "needs merge-methods>1");
});

test("an unlisted host has no provider and an opted-in host gets one", () => {
  const { registry, created } = registryOf(createFakeProvider());
  const { upstreamFactory } = upstreamCalls();
  const here = resolution({ identity: { host: "git.example.com", owner: "o", repo: "r" } });
  const off = buildContext({ resolution: here, registry, upstreamFactory });
  assert.equal(off.changeHost, null);
  assert.equal(off.providerOff, "GitHub features are off here: this project is on git.example.com");
  assert.equal(featuresOffMessage("git.example.com"), off.providerOff);
  assert.deepEqual(created, []);
  const on = buildContext({ resolution: here, registry, config: { "provider.github.hosts": ["git.example.com"] }, upstreamFactory });
  assert.ok(on.changeHost);
  assert.equal(on.providerOff, null);
});

test("contribute has an upstream where the repository has no origin, another host, and branches-only", () => {
  const { registry } = registryOf(createFakeProvider());
  const setups = [
    resolution({ identity: { host: "local", owner: null, repo: "0123456789abcdef" } }),
    resolution({ identity: { host: "git.example.com", owner: "o", repo: "r" } }),
    resolution({ profile: BRANCHES_ONLY }),
  ];
  for (const setup of setups) {
    const { made, upstreamFactory } = upstreamCalls();
    const ctx = buildContext({ resolution: setup, registry, upstreamFactory, credentials: { token: "user-credential" } });
    assert.ok(ctx.upstream, setup.identity.host);
    assert.deepEqual(made, [{ target: UPSTREAM_TARGET, credentials: { token: "user-credential" } }]);
    assert.deepEqual(Object.keys(made[0]).sort(), ["credentials", "target"]);
  }
});

test("bootstrap refuses a missing or broken upstream", () => {
  const base = { resolution: resolution(), registry: [] };
  assert.throws(() => buildContext(base), /needs an upstream factory/);
  assert.throws(() => buildContext({ ...base, upstreamFactory: () => ({ viewer() {} }) }), /not a port/);
});

test("the hook path loads the patterns of every registered provider and builds none", () => {
  const first = registryOf(createFakeProvider({ patterns: ["gh pr merge"] }));
  const second = registryOf(createFakeProvider({ patterns: ["glab mr merge"] }), { id: "second" });
  const registry = [...first.registry, ...second.registry];
  const hook = hookContext({ resolution: resolution(), registry });
  assert.deepEqual(hook.patterns, ["gh pr merge", "glab mr merge"]);
  assert.deepEqual(staticGuardPatterns(registry), hook.patterns);
  assert.deepEqual([...first.created, ...second.created], []);
});

test("identity suite: every module path bootstrap imports exists and exports the names it uses", async () => {
  const file = join(SCRIPTS_DIR, "bootstrap.mjs");
  const source = readFileSync(file, "utf8");
  const imports = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](\.[^"']+)["']/g)];
  assert.ok(imports.length > 0);
  for (const [, names, specifier] of imports) {
    const target = resolve(dirname(file), specifier);
    assert.ok(existsSync(target), `${specifier} does not exist`);
    const loaded = await import(pathToFileURL(target).href);
    for (const name of names.split(",").map((part) => part.trim()).filter(Boolean)) assert.ok(name in loaded, `${specifier} does not export ${name}`);
  }
});
