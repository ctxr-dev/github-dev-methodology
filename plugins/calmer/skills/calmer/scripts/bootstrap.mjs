import { join } from "node:path";
import { accountFolder, calmerHome } from "./core/paths.mjs";
import { UPSTREAM_METHODS, UPSTREAM_TARGET, checkUpstream } from "./core/ports.mjs";
import { readLogin } from "./providers/github/login.mjs";

export const GITHUB_HOSTS_KEY = "provider.github.hosts";
export const DEFAULT_GITHUB_HOSTS = Object.freeze(["github.com"]);
export const BRANCHES_ONLY = "branches-only";

export const featuresOffMessage = (host) => `GitHub features are off here: this project is on ${host}`;

export function hostsOf(entry, config = {}) {
  return entry.hostsKey === undefined ? entry.hosts : (config[entry.hostsKey] ?? entry.hosts);
}

export function staticGuardPatterns(registry) {
  return registry.flatMap((entry) => [...entry.guardPatterns()]);
}

const hostEntryOf = (registry, host, config) => registry.find((entry) => hostsOf(entry, config).includes(host)) ?? null;

function chooseEntries(registry, resolution, config) {
  if (resolution.profile === BRANCHES_ONLY) return { host: null, store: null };
  const host = hostEntryOf(registry, resolution.identity.host, config);
  const kind = resolution.tracker?.kind;
  const store = registry.find((entry) => (entry.trackerKinds ?? []).includes(kind) && (entry.hostBound === false || hostsOf(entry, config).includes(resolution.identity.host))) ?? null;
  return { host, store };
}

function requirement(name, ctx) {
  if (name === "change-host") return ctx.changeHost !== null;
  if (name === "work-items") return ctx.workItems !== null;
  return ctx.client?.id === name;
}

export function buildContext({ resolution, config = {}, registry = [], upstreamFactory, credentials = null, clients = [], detectedClient = null, contextPack = null, transport = null, severityMapOf = () => ({}) }) {
  if (typeof upstreamFactory !== "function") throw new Error("calmer: bootstrap needs an upstream factory");
  const upstream = upstreamFactory({ target: UPSTREAM_TARGET, credentials });
  const problems = checkUpstream(upstream);
  if (problems.length > 0) throw new Error(`calmer: the upstream is not a port: ${problems.join("; ")}`);
  const { host, store } = chooseEntries(registry, resolution, config);
  const built = new Map();
  const provider = (entry) => {
    if (entry === null) return null;
    if (!built.has(entry)) built.set(entry, entry.create({ identity: resolution.identity, config, transport, severityMap: severityMapOf() }));
    return built.get(entry);
  };
  const hostProvider = provider(host);
  const storeProvider = provider(store);
  const clientMap = new Map(clients.map((adapter) => [adapter.id, adapter]));
  const ctx = {
    resolution,
    identity: resolution.identity,
    profile: resolution.profile,
    facts: resolution.facts ?? {},
    config,
    changeHost: hostProvider?.changeHost ?? null,
    governance: hostProvider?.governance ?? null,
    workItems: storeProvider?.workItems ?? null,
    upstream,
    clients: clientMap,
    client: clientMap.get(detectedClient) ?? null,
    contextPack,
    providerOff: host === null && resolution.profile !== BRANCHES_ONLY ? featuresOffMessage(resolution.identity.host) : null,
    probes: () => (hostProvider === null ? [] : hostProvider.probes()),
  };
  ctx.requires = (names) => {
    const missing = names.filter((name) => !requirement(name, ctx));
    return missing.length === 0 ? { active: true } : { active: false, inert: true, reason: `needs ${missing.join(", ")}` };
  };
  return Object.freeze(ctx);
}

export function scopeFactsOf({ registry, identity, config = {}, transport }) {
  const entry = hostEntryOf(registry, identity.host, config);
  return entry === null ? null : (entry.create({ identity, config, transport }).scopeFacts ?? null);
}

function lazyDriftMembers(githubDriftMembers, transport) {
  let built = null;
  const members = () => (built ??= githubDriftMembers({ transport }));
  return Object.freeze({ contracts: () => members().contracts(), probes: () => members().probes() });
}

export async function productionRegistry() {
  const { githubHost } = await import("./providers/github/adapter.mjs");
  const { githubDriftMembers } = await import("./providers/github/contracts/index.mjs");
  const { githubIssues } = await import("./providers/github/work-items.mjs");
  const driftingHost = Object.freeze({ ...githubHost, create: (options) => githubHost.create({ ...options, members: lazyDriftMembers(githubDriftMembers, options.transport) }) });
  return Object.freeze([driftingHost, githubIssues]);
}

function lazyPort(build, methods) {
  let pending = null;
  const ready = () => {
    pending ??= Promise.resolve().then(build).catch((error) => {
      pending = null;
      throw error;
    });
    return pending;
  };
  return Object.fromEntries(methods.map((name) => [name, async (...args) => (await ready())[name](...args)]));
}

export const lazyTransport = (build) => Object.freeze(lazyPort(build, ["graphql", "rest"]));

export const lazyUpstream = (build) => Object.freeze({ target: UPSTREAM_TARGET, ...lazyPort(build, UPSTREAM_METHODS) });

const productionLogin = (identity, exec) => (identity === undefined || identity === null ? undefined : readLogin(exec(), identity.host));

export function productionTransport({ home, host, env = process.env, atomic, exec = null, makeScheduler = null, assertSendable, budgetMs = null, fast = false }) {
  return lazyTransport(async () => {
    const { boundedExec, createExec } = await import("./core/exec.mjs");
    const { createLoginScheduler } = await import("./core/request/scheduler.mjs");
    const { createTransport } = await import("./providers/github/transport.mjs");
    const base = exec ?? createExec({ home, env });
    const runner = budgetMs === null ? base : boundedExec(base, budgetMs);
    const login = readLogin(runner, host);
    const scheduler = (makeScheduler ?? createLoginScheduler)({ home, host, login, atomic, fast });
    return createTransport({ exec: runner, scheduler, assertSendable, hostname: host });
  });
}

const [UPSTREAM_HOST] = UPSTREAM_TARGET.split("/");
const NOT_SET_UP = "calmer: calmer is not set up on this machine: run calmer init";

export function productionUpstream({ home, env = process.env, atomic, exec, assertSendable }) {
  return lazyUpstream(async () => {
    const root = home();
    if (root === null) throw new Error(NOT_SET_UP);
    const { createGithubUpstream } = await import("./providers/github/upstream.mjs");
    const runner = exec();
    const transport = productionTransport({ home: root, host: UPSTREAM_HOST, env, atomic: atomic(), exec: runner, assertSendable });
    return createGithubUpstream({ transport, exec: runner });
  });
}

const requestHost = (found) => (found === undefined || found === null || found.host === "local" ? "github.com" : found.host);

export function productionRequestTransport({ home, identity, env = process.env, atomic, exec, assertSendable, makeScheduler = null }) {
  return lazyTransport(async () => {
    const root = home();
    if (root === null) throw new Error(NOT_SET_UP);
    return productionTransport({ home: root, host: requestHost(identity()), env, atomic: atomic(), exec: exec(), makeScheduler, assertSendable });
  });
}

const notSetUp = (identity) => ({ identity, profile: BRANCHES_ONLY, tracker: null, facts: {} });

function settled(make) {
  let outcome = null;
  return () => {
    if (outcome === null) {
      try {
        outcome = { value: make() };
      } catch (error) {
        outcome = { error };
      }
    }
    if ("error" in outcome) throw outcome.error;
    return outcome.value;
  };
}

async function loadParts(seams) {
  const { ASSETS_DIR, configContext } = await import("./core/config/context.mjs");
  const { readLayers } = await import("./core/config/layers.mjs");
  const { isActive } = await import("./core/config/activation.mjs");
  const { layerKind, resolve } = await import("./core/registry/resolve.mjs");
  const { rowsOf } = await import("./core/registry/rows.mjs");
  const { loadProfiles } = await import("./core/registry/profiles.mjs");
  const { ADAPTERS, detectClient } = await import("./clients/detect.mjs");
  const { createExec } = await import("./core/exec.mjs");
  const { createContextPack } = await import("./core/context/pack.mjs");
  const { permissionReader } = await import("./core/acceptance/untrusted.mjs");
  const registry = seams.registry ?? (await productionRegistry());
  const { sessionFromEnvironment } = await import("./core/worktrees/runtime.mjs");
  const { heldLeaseOf } = await import("./core/worktrees/held-lease.mjs");
  return { ASSETS_DIR, configContext, readLayers, isActive, layerKind, resolve, rowsOf, loadProfiles, ADAPTERS, detectClient, createExec, createContextPack, permissionReader, registry, sessionFromEnvironment, heldLeaseOf };
}

const adaptersOf = (parts) => Object.values(parts.ADAPTERS);
const globalLayers = (layers, parts) => layers.filter((layer) => parts.layerKind(layer) === "global");

function structuralResolution({ parts, identity, layers, active, rows, profiles }) {
  const first = (key) => parts.resolve(layers, rows, undefined, key);
  const id = active ? first("profile").value : BRANCHES_ONLY;
  const profile = profiles.get(id);
  if (profile === undefined) throw new Error(`calmer: the profile ${id} is not a built-in or custom profile`);
  const tracker = active ? { kind: first("tracker.kind").source === "default" ? profile.tracker : first("tracker.kind").value } : null;
  const structural = { profile: id, "tracker.kind": tracker?.kind ?? "none", "provider.github.hosts": first("provider.github.hosts").value, active };
  return { profile, structural, resolution: active ? { identity, profile: id, tracker, facts: {} } : notSetUp(identity) };
}

function capabilitiesOf(profile, ctx) {
  const supplied = profile.uses.filter((name) => ctx.requires([name]).active);
  return ctx.client === null ? supplied : [...supplied, ctx.client.id];
}

function configReaderOf({ parts, layers, rows, profile, structural, context }) {
  const facts = settled(() => ({ profile, capabilities: capabilitiesOf(profile, context()), clients: [] }));
  return (key) => (Object.hasOwn(structural, key) ? structural[key] : parts.resolve(layers, rows, facts(), key).value);
}

function composeRepository({ parts, home, identity, view, env, exec, assertSendable, upstream, fast, makeScheduler }) {
  const layers = home === null ? [] : parts.readLayers({ home, identity, atomic: view.atomic, registry: view.registry });
  const active = identity !== null && parts.isActive(layers.find((layer) => parts.layerKind(layer) === "repo"));
  const applying = active ? layers : globalLayers(layers, parts);
  const rows = parts.rowsOf(view.registry);
  const profiles = home === null ? parts.loadProfiles(join(parts.ASSETS_DIR, "profiles")) : view.profiles;
  const { profile, structural, resolution } = structuralResolution({ parts, identity, layers: applying, active, rows, profiles });
  const transport = resolution.profile === BRANCHES_ONLY ? null : productionTransport({ home, host: identity.host, env, atomic: view.atomic, exec, assertSendable, fast, makeScheduler });
  let context = null;
  const config = configReaderOf({ parts, layers: applying, rows, profile, structural, context: () => context });
  const permissionOf = transport === null ? null : parts.permissionReader(transport, identity);
  const severityMapOf = () => parts.resolve(applying, rows, { profile, capabilities: ["change-host"], clients: [] }, "review.severity_map").value;
  const contextPack = (request) => parts.createContextPack({ config, workItems: context.workItems, permissionOf })(request);
  context = buildContext({ resolution, config: structural, registry: parts.registry, upstreamFactory: () => upstream, clients: adaptersOf(parts), detectedClient: parts.detectClient(env), contextPack, transport, severityMapOf });
  return { built: context, config };
}

function composition({ seams, env, cwd, parts, fast }) {
  const account = settled(() => seams.account ?? accountFolder());
  const home = settled(() => calmerHome(account()));
  const exec = settled(() => seams.exec ?? parts.createExec({ home: home(), env }));
  const view = settled(() => parts.configContext({ account: account(), home: home(), cwd, env, exec: exec(), registry: seams.keyRegistry }));
  const identityRead = settled(() => view().identity);
  const identity = () => {
    try {
      return home() === null ? undefined : identityRead();
    } catch {
      return undefined;
    }
  };
  const upstream = productionUpstream({ home, env, atomic: () => view().atomic, exec, assertSendable: seams.assertSendable });
  const transport = productionRequestTransport({ home, identity, env, atomic: () => view().atomic, exec, assertSendable: seams.assertSendable, makeScheduler: seams.makeScheduler ?? null });
  const repository = settled(() => composeRepository({ parts, home: home(), identity: home() === null ? null : identityRead(), view: view(), env, exec: exec(), assertSendable: seams.assertSendable, upstream, fast, makeScheduler: seams.makeScheduler ?? null }));
  return { account, identity, repository, upstream, exec, transport };
}

function evidenceOf(repository) {
  const pullFor = async (query) => {
    const changeHost = repository().built.changeHost;
    return typeof changeHost?.pullFor === "function" ? changeHost.pullFor(query) : null;
  };
  const openPullsOfMine = async () => {
    const changeHost = repository().built.changeHost;
    return typeof changeHost?.openPullsOfMine === "function" ? changeHost.openPullsOfMine() : [];
  };
  return Object.freeze({ pullFor, openPullsOfMine });
}

export function productionContext(seams = {}) {
  return async (base) => {
    const parts = await loadParts(seams);
    const env = seams.env ?? process.env;
    const cwd = seams.cwd ?? process.cwd();
    const { account, identity, repository, upstream, exec, transport } = composition({ seams, env, cwd, parts, fast: base.flags?.fast === true });
    const standalone = buildContext({ resolution: notSetUp(null), registry: [], upstreamFactory: () => upstream, clients: adaptersOf(parts), detectedClient: parts.detectClient(env) });
    const fixed = (value) => ({ value, enumerable: false });
    const lazy = (read) => ({ get: read, enumerable: false });
    const fromRepository = (name) => lazy(() => repository().built[name]);
    const configKey = (key) => repository().config(key);
    const packFor = async (request) => repository().built.contextPack(request);
    const clientSession = () => {
      const found = parts.sessionFromEnvironment({ env, ancestor: () => exec().clientAncestor?.() ?? null });
      return found.client === "unknown" ? null : found;
    };
    const ownSession = base.session === undefined ? { session: { get: clientSession, enumerable: true } } : {};
    return Object.defineProperties({ ...base, env, cwd }, {
      accountHome: lazy(account),
      identity: lazy(identity),
      facts: fixed(standalone.facts),
      contextPack: fixed(packFor),
      upstream: fixed(upstream),
      transport: fixed(transport),
      clients: fixed(standalone.clients),
      client: fixed(standalone.client),
      config: fixed(configKey),
      resolution: fromRepository("resolution"),
      profile: fromRepository("profile"),
      changeHost: fromRepository("changeHost"),
      governance: fromRepository("governance"),
      evidence: fixed(evidenceOf(repository)),
      login: lazy(() => productionLogin(identity(), exec)),
      lease: lazy(function () { return parts.heldLeaseOf(this); }),
      workItems: fromRepository("workItems"),
      providerOff: fromRepository("providerOff"),
      probes: fromRepository("probes"),
      requires: fromRepository("requires"),
      ...ownSession,
    });
  };
}
