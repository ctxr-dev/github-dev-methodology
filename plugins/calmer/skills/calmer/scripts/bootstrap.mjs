import { UPSTREAM_TARGET, checkUpstream } from "./core/ports.mjs";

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

export function hookContext({ resolution, registry }) {
  return Object.freeze({ resolution, patterns: staticGuardPatterns(registry) });
}

function chooseEntries(registry, resolution, config) {
  if (resolution.profile === BRANCHES_ONLY) return { host: null, store: null };
  const host = registry.find((entry) => hostsOf(entry, config).includes(resolution.identity.host)) ?? null;
  const kind = resolution.tracker?.kind;
  const store = registry.find((entry) => (entry.trackerKinds ?? []).includes(kind) && (entry.hostBound === false || hostsOf(entry, config).includes(resolution.identity.host))) ?? null;
  return { host, store };
}

function requirement(name, ctx) {
  if (name === "change-host") return ctx.changeHost !== null;
  if (name === "work-items") return ctx.workItems !== null;
  if (name === "merge-methods>1") return (ctx.facts.mergeMethods ?? 0) > 1;
  return ctx.client?.id === name;
}

export function buildContext({ resolution, config = {}, registry = [], upstreamFactory, credentials = null, clients = [], detectedClient = null, contextPack = null }) {
  if (typeof upstreamFactory !== "function") throw new Error("calmer: bootstrap needs an upstream factory");
  const upstream = upstreamFactory({ target: UPSTREAM_TARGET, credentials });
  const problems = checkUpstream(upstream);
  if (problems.length > 0) throw new Error(`calmer: the upstream is not a port: ${problems.join("; ")}`);
  const { host, store } = chooseEntries(registry, resolution, config);
  const built = new Map();
  const provider = (entry) => {
    if (entry === null) return null;
    if (!built.has(entry)) built.set(entry, entry.create({ identity: resolution.identity, config }));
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
