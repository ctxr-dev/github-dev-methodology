import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const directories = (dir) => readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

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

function setOf(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return typeof parsed?.set === "object" && parsed.set !== null ? parsed.set : {};
  } catch {
    return {};
  }
}

export function affectedBy({ home, scope, identity, key }) {
  const repos = listRepoLayers(home);
  const inScope = scope === "org" ? repos.filter((repo) => repo.id.startsWith(`${identity.host}/${identity.owner}/`)) : repos;
  const affected = [];
  const unaffected = [];
  for (const repo of inScope) {
    const [host, owner] = repo.id.split("/");
    const overridden = Object.hasOwn(setOf(repo.path), key) || (scope === "global" && host !== "local" && Object.hasOwn(setOf(join(home, "orgs", host, owner, "config.json")), key));
    (overridden ? unaffected : affected).push(repo.id);
  }
  return { affected, unaffected };
}

export function repoUsingProfile(home) {
  const usage = new Map();
  for (const repo of listRepoLayers(home)) {
    const profile = setOf(repo.path).profile;
    if (typeof profile === "string") usage.set(profile, [...(usage.get(profile) ?? []), repo.id]);
  }
  return usage;
}
