import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { layered } from "../registry/resolve.mjs";

const directories = (dir) => readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const NO_LAYER = Object.freeze({ set: Object.freeze({}), active: false, unreadable: false });
const orgPath = (home, host, owner) => join(home, "orgs", host, owner, "config.json");

function collect(dir, parts, depth, found) {
  for (const name of directories(dir)) {
    if (depth > 1) collect(join(dir, name), [...parts, name], depth - 1, found);
    else if (existsSync(join(dir, name, "config.json"))) found.push({ id: [...parts, name].join("/"), path: join(dir, name, "config.json") });
  }
}

export function listRepoLayers(home) {
  const root = join(home, "repos");
  if (!existsSync(root)) return [];
  const found = [];
  for (const host of directories(root)) collect(join(root, host), [host], host === "local" ? 1 : 2, found);
  return found.sort((left, right) => (left.id < right.id ? -1 : 1));
}

function peek(path) {
  if (!existsSync(path)) return NO_LAYER;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return { set: typeof parsed?.set === "object" && parsed.set !== null ? parsed.set : {}, active: parsed?.active === true, unreadable: false };
  } catch {
    return { ...NO_LAYER, unreadable: true };
  }
}

function lookup(path, label, unreadable) {
  const layer = peek(path);
  if (layer.unreadable) unreadable.add(label);
  return layer;
}

const layerSets = ({ global, org, own }) => [{ scope: "global", set: global.set }, { scope: "org", set: org.set }, { scope: "repo", set: own.set }];
const withValue = (layers, scope, key, value) => layers.map((layer) => (layer.scope === scope ? { ...layer, set: { ...layer.set, [key]: value } } : layer));

export function affectedBy({ home, scope, identity, row, value }) {
  const repos = listRepoLayers(home);
  const inScope = scope === "org" ? repos.filter((repo) => repo.id.startsWith(`${identity.host}/${identity.owner}/`)) : repos;
  const affected = [];
  const unaffected = [];
  const unreadable = new Set();
  const global = lookup(join(home, "config.json"), "global", unreadable);
  for (const repo of inScope) {
    const [host, owner] = repo.id.split("/");
    const own = lookup(repo.path, repo.id, unreadable);
    const org = host === "local" ? NO_LAYER : lookup(orgPath(home, host, owner), `org:${host}/${owner}`, unreadable);
    if (own.unreadable || org.unreadable || global.unreadable) continue;
    if (scope === "org" && !own.active) continue;
    const before = layerSets({ global, org, own });
    const after = withValue(before, scope, row.id, value);
    (isDeepStrictEqual(layered(before, row).value, layered(after, row).value) ? unaffected : affected).push(repo.id);
  }
  return { affected, unaffected, unreadable: [...unreadable].sort() };
}

export function repoUsingProfile(home) {
  const usage = new Map();
  const unreadable = new Set();
  const global = lookup(join(home, "config.json"), "global", unreadable);
  for (const repo of listRepoLayers(home)) {
    const [host, owner] = repo.id.split("/");
    const own = lookup(repo.path, repo.id, unreadable);
    if (!own.active) continue;
    const org = host === "local" ? NO_LAYER : lookup(orgPath(home, host, owner), `org:${host}/${owner}`, unreadable);
    const profile = [own.set.profile, org.set.profile, global.set.profile].find((value) => typeof value === "string");
    if (profile !== undefined) usage.set(profile, [...(usage.get(profile) ?? []), repo.id]);
  }
  return { usage, unreadable: [...unreadable].sort() };
}
