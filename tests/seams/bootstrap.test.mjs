import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { BRANCHES_ONLY, buildContext, featuresOffMessage, productionRegistry, scopeFactsOf, staticGuardPatterns } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { lazyTransport, lazyUpstream, productionTransport } from "../../plugins/calmer/skills/calmer/scripts/bootstrap/production-ports.mjs";
import { UPSTREAM_METHODS, UPSTREAM_TARGET, checkUpstream, createClientAdapter } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { githubHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { githubIssues } from "../../plugins/calmer/skills/calmer/scripts/providers/github/work-items.mjs";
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

test("a key that requires work-items or a client id resolves by capability, and a name that is neither is never met", () => {
  const { registry } = registryOf(createFakeProvider());
  const clients = [createClientAdapter("codex"), createClientAdapter("claude")];
  const ctx = buildContext({ resolution: resolution(), registry, clients, detectedClient: "codex", upstreamFactory: upstreamCalls().upstreamFactory });
  assert.deepEqual(ctx.requires(["change-host", "work-items", "codex"]), { active: true });
  assert.equal(ctx.requires(["claude"]).active, false);
  assert.deepEqual(ctx.requires(["merge-methods>1"]), { active: false, inert: true, reason: "needs merge-methods>1" });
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
  assert.deepEqual(staticGuardPatterns(registry), ["gh pr merge", "glab mr merge"]);
  assert.deepEqual([...first.created, ...second.created], []);
});

const COMPOSITION_FILES = ["bootstrap.mjs", join("bootstrap", "production-ports.mjs")];

test("identity suite: every module path bootstrap imports exists and exports the names it uses", async () => {
  for (const name of COMPOSITION_FILES) {
    const file = join(SCRIPTS_DIR, name);
    const source = readFileSync(file, "utf8");
    const fromStatic = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](\.[^"']+)["']/g)];
    const fromDynamic = [...source.matchAll(/const\s*\{([^}]*)\}\s*=\s*await import\(\s*["'](\.[^"']+)["']\s*\)/g)];
    assert.equal([...source.matchAll(/\bimport\(/g)].length, fromDynamic.length, `${name}: every dynamic import is a destructured await of a literal path`);
    assert.ok(fromStatic.length > 0 && fromDynamic.length > 0, `${name} imports statically and dynamically`);
    for (const [, names, specifier] of [...fromStatic, ...fromDynamic]) {
      const target = resolve(dirname(file), specifier);
      assert.ok(existsSync(target), `${name}: ${specifier} does not exist`);
      const loaded = await import(pathToFileURL(target).href);
      for (const exported of names.split(",").map((part) => part.trim()).filter(Boolean)) assert.ok(exported in loaded, `${name}: ${specifier} does not export ${exported}`);
    }
  }
});

const BOOTSTRAP_URL = pathToFileURL(join(SCRIPTS_DIR, "bootstrap.mjs")).href;
const aTransport = () => ({ graphql() {}, rest() {} });
const hostEntry = (create, extra = {}) => ({ id: "host", hosts: ["github.com"], hostsKey: "provider.github.hosts", trackerKinds: [], guardPatterns: () => [], create, ...extra });

test("the production registry holds the GitHub change host and the GitHub work-item store", async () => {
  const registry = await productionRegistry();
  assert.equal(registry.length, 2);
  assert.equal(registry[0].id, githubHost.id);
  assert.deepEqual([registry[0].hosts, registry[0].hostsKey, registry[0].guardPatterns], [githubHost.hosts, githubHost.hostsKey, githubHost.guardPatterns]);
  assert.equal(registry[1], githubIssues);
  assert.equal(Object.isFrozen(registry), true);
  assert.ok(staticGuardPatterns(registry).length > 0);
});

test("the production registry loads when bootstrap is the first module of the process", () => {
  const script = `const bootstrap = await import(${JSON.stringify(BOOTSTRAP_URL)});\nconst registry = await bootstrap.productionRegistry();\nconsole.log(registry.map((entry) => entry.id).join(","));`;
  const out = execFileSync(process.execPath, ["--input-type=module", "--eval", script], { encoding: "utf8" });
  assert.equal(out.trim(), "github,github-issues");
});

test("buildContext hands one transport to the change host and to the work-item store", () => {
  const transport = aTransport();
  const created = [];
  const host = hostEntry((options) => (created.push(["host", options]), createFakeProvider()));
  const store = hostEntry((options) => (created.push(["store", options]), createFakeProvider()), { id: "store", hosts: [], hostBound: false, trackerKinds: ["github"] });
  buildContext({ resolution: resolution(), registry: [host, store], upstreamFactory: upstreamCalls().upstreamFactory, transport });
  assert.deepEqual(created.map(([name]) => name), ["host", "store"]);
  for (const [, options] of created) {
    assert.equal(options.transport, transport);
    assert.deepEqual(options.identity, { host: "github.com", owner: "o", repo: "r" });
  }
});

test("a lazy transport builds nothing until its first call, builds once, and builds again after a failed build", async () => {
  const sent = [];
  const real = { graphql: async (...args) => (sent.push(["graphql", ...args]), "g"), rest: async (...args) => (sent.push(["rest", ...args]), "r") };
  let builds = 0;
  const lazy = lazyTransport(() => ((builds += 1), real));
  assert.equal(builds, 0);
  assert.equal(await lazy.graphql("query", { a: 1 }, { write: false }), "g");
  assert.equal(await lazy.rest("GET", "user"), "r");
  assert.equal(builds, 1);
  assert.deepEqual(sent, [["graphql", "query", { a: 1 }, { write: false }], ["rest", "GET", "user"]]);
  let attempts = 0;
  const flaky = lazyTransport(() => {
    attempts += 1;
    if (attempts === 1) throw new Error("not ready");
    return real;
  });
  await assert.rejects(flaky.graphql("q"), /not ready/);
  assert.equal(await flaky.graphql("q"), "g");
  assert.equal(attempts, 2);
});

test("a lazy upstream names its target, passes the port check, builds nothing until its first call and builds again after a failed build", async () => {
  const real = Object.fromEntries(UPSTREAM_METHODS.map((name) => [name, async (...args) => [name, ...args]]));
  let builds = 0;
  const lazy = lazyUpstream(() => ((builds += 1), real));
  assert.equal(lazy.target, UPSTREAM_TARGET);
  assert.deepEqual(checkUpstream(lazy), []);
  assert.equal(Object.isFrozen(lazy), true);
  assert.equal(builds, 0);
  assert.deepEqual(await lazy.search({ kind: "issue", terms: ["x"] }), ["search", { kind: "issue", terms: ["x"] }]);
  assert.deepEqual(await lazy.viewer(), ["viewer"]);
  assert.equal(builds, 1);
  let attempts = 0;
  const flaky = lazyUpstream(() => {
    attempts += 1;
    if (attempts === 1) throw new Error("not ready");
    return real;
  });
  await assert.rejects(flaky.viewer(), /not ready/);
  assert.deepEqual(await flaky.viewer(), ["viewer"]);
  assert.equal(attempts, 2);
});

const HTTP_OK = 'HTTP/2.0 200 OK\r\nx-github-request-id: R1\r\n\r\n{"data":{"viewer":{"login":"meshin-dev"}}}';
const passThrough = { run: async (spec, execute) => ({ ...(await execute()), attempts: 1 }) };
const isLoginRead = (args) => args.includes("--jq");
const sendable = async () => {};

function fakeGh({ login = () => ({ status: 0, stdout: "meshin-dev\n" }) } = {}) {
  const calls = [];
  const run = (tool, args) => (calls.push({ tool, args }), { stderr: "", error: null, ...(isLoginRead(args) ? login() : { status: 0, stdout: HTTP_OK }) });
  return { calls, run };
}

test("the production transport builds on first use: it reads the gh login once, keys the store by host and login, and sends through createTransport", async () => {
  const gh = fakeGh();
  const stores = [];
  const atomic = { writeKind() {}, removeKind() {} };
  const transport = productionTransport({ home: "/h", host: "ghe.example.com", exec: gh, atomic, assertSendable: sendable, makeScheduler: (options) => (stores.push(options), passThrough) });
  assert.deepEqual([gh.calls, stores], [[], []]);
  const first = await transport.graphql("query { viewer { login } }");
  await transport.rest("GET", "user");
  assert.deepEqual(first.body, { data: { viewer: { login: "meshin-dev" } } });
  assert.deepEqual(stores, [{ home: "/h", host: "ghe.example.com", login: "meshin-dev", atomic, fast: false }]);
  assert.deepEqual(gh.calls[0], { tool: "gh", args: ["api", "--hostname", "ghe.example.com", "user", "--jq", ".login"] });
  assert.equal(gh.calls.filter((call) => isLoginRead(call.args)).length, 1);
  assert.ok(gh.calls.slice(1).every((call) => call.args.includes("--hostname")));
});

test("a failed login read leaves nothing built, and the next call reads it again", async () => {
  let signedIn = false;
  const gh = fakeGh({ login: () => (signedIn ? { status: 0, stdout: "me\n" } : { status: 1, stdout: "" }) });
  const transport = productionTransport({ home: "/h", host: "github.com", exec: gh, atomic: {}, assertSendable: sendable, makeScheduler: () => passThrough });
  await assert.rejects(transport.rest("GET", "user"), /cannot read the gh login on github.com/);
  signedIn = true;
  assert.equal((await transport.rest("GET", "user")).status, 200);
});

test("the scope facts come from the provider that owns the host, and from none on an unlisted host", () => {
  const scopeFacts = async () => ({ kind: "issue" });
  const created = [];
  const entry = hostEntry((options) => (created.push(options), { scopeFacts }));
  const transport = aTransport();
  const identity = { host: "github.com", owner: "o", repo: "r" };
  assert.equal(scopeFactsOf({ registry: [entry], identity, transport }), scopeFacts);
  assert.deepEqual(created, [{ identity, config: {}, transport }]);
  const elsewhere = { host: "git.example.com", owner: "o", repo: "r" };
  assert.equal(scopeFactsOf({ registry: [entry], identity: elsewhere, transport }), null);
  assert.equal(created.length, 1);
  assert.equal(scopeFactsOf({ registry: [entry], identity: elsewhere, config: { "provider.github.hosts": ["git.example.com"] }, transport }), scopeFacts);
  assert.equal(scopeFactsOf({ registry: [hostEntry(() => ({}))], identity, transport }), null);
});
