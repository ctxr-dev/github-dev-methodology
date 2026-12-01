import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { isActive } from "../config/activation.mjs";
import { scanHarness } from "../harness-scan/scan.mjs";
import { loadTopics } from "../harness-scan/topics.mjs";
import { gitRefCheck } from "../naming/check.mjs";
import { loadProfiles } from "../registry/profiles.mjs";
import { layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";

const LEVELS = Object.freeze({ ok: "ok", info: "ok", warn: "warn", loud: "warn", fail: "fail", error: "fail" });

const asLine = (entry) => {
  const parts = Array.isArray(entry.lines) ? entry.lines : null;
  return { id: entry.id, level: LEVELS[entry.level] ?? "fail", message: parts === null ? entry.message : parts.join("; "), ...(parts === null ? {} : { details: parts }) };
};
const asLines = (value) => (Array.isArray(value) ? value : [value]).map(asLine);
const withHome = (make) => (ports, loaded) => (ports.home === null ? [] : make(ports, loaded));

const repoLayer = (layers) => layers.find((layer) => String(layer.scope).startsWith("repo"));
const valueOf = (ports, key) => layered(ports.layersRead.layers, rowsOf(ports.registry).get(key)).value;

function gitWorks(exec) {
  try {
    exec.binary("git");
    return true;
  } catch (error) {
    if (error?.name === "ExecRefused") return false;
    throw error;
  }
}

function gitOf(exec) {
  return (args, cwd) => exec.run("git", args, { cwd });
}

function authority(ports, loaded) {
  if (!gitWorks(ports.exec)) return [{ id: "authority", level: "warn", message: "git config files: not compared, because Calmer has not recorded git yet; run calmer doctor in your own terminal once" }];
  const { dataDir = join(ports.assetsDir, "guard") } = ports;
  return asLines(loaded.authorityCheck({ dataDir, atomic: ports.atomic, home: ports.home, git: gitOf(ports.exec), cwd: ports.cwd, account: ports.account, exists: ports.exists, read: ports.read }));
}

function configRegistry(ports, loaded) {
  return asLines(loaded.customProfileUsage({ home: ports.home, builtIn: loadProfiles(join(ports.assetsDir, "profiles")) }));
}

const OWNED_BY_DOCTOR = new Set(["init-home", "init-records"]);

function initHarness(ports, loaded) {
  const { layers } = ports.layersRead;
  const topics = loadTopics();
  const roots = { account: ports.account, repoRoot: ports.repoRoot };
  const scan = scanHarness({ account: ports.account, repoRoot: ports.repoRoot, skillFiles: ports.skillFiles ?? [], topics });
  const answeredKeys = layers.flatMap((layer) => Object.keys(layer.set ?? {}));
  const found = loaded.initHarnessChecks({ registry: ports.registry, layers, home: ports.home, atomic: ports.atomic, scan, topics, roots, answeredKeys, all: ports.all, account: ports.account });
  return asLines(found).filter((entry) => !OWNED_BY_DOCTOR.has(entry.id));
}

function filesystem(ports, loaded) {
  return asLines(loaded.filesystemCheck(ports.home));
}

function naming(ports, loaded) {
  const rows = rowsOf(ports.registry);
  if (!isActive(repoLayer(ports.layersRead.layers))) return [];
  const stored = Object.fromEntries(["branch", "title", "body"].map((kind) => [kind, valueOf(ports, `naming.${kind}`)]));
  const mergeStyle = rows.has("merge.style") ? valueOf(ports, "merge.style") : null;
  const keyPattern = rows.has("naming.key_pattern") ? valueOf(ports, "naming.key_pattern") : undefined;
  const refCheck = gitRefCheck((tool, args) => ports.exec.run(tool, args));
  return asLines(loaded.namingChecks({ naming: stored, mergeStyle, ...(keyPattern === undefined ? {} : { keyPattern }) }, { refCheck }));
}

function outcomes(ports, loaded) {
  const repo = repoLayer(ports.layersRead.layers);
  const reviewers = isActive(repo) ? valueOf(ports, "review.reviewers") : {};
  return asLines([...loaded.reviewerChecks({ reviewers: reviewers ?? {} }), loaded.outcomeCopyCheck()]);
}

function storeFiles(home) {
  const base = join(home, "state");
  if (!existsSync(base)) return [];
  const names = (folder) => readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  return names(base).flatMap((host) => names(join(base, host)).map((login) => ({ host, login, path: join(base, host, login, "ratelimit.sqlite") }))).filter(({ path }) => existsSync(path));
}

async function requestLayer(ports, loaded) {
  const lines = [];
  for (const { host, login, path } of storeFiles(ports.home)) lines.push({ ...asLine(await loaded.requestLayerCheck(path)), id: `request-layer.${host}.${login}` });
  return lines;
}

function secrets(ports, loaded) {
  return asLines(loaded.secretsCheck({ home: ports.home, atomic: ports.atomic, dataDir: join(ports.assetsDir, "data", "secrets"), now: ports.now, read: ports.read }));
}

function workItems(ports, loaded) {
  return asLines(loaded.workItemsChecks({ trackerKind: ports.resolution?.tracker?.kind ?? null, workItems: ports.workItems ?? null }));
}

function skillSurfaces(ports, loaded) {
  return asLines(loaded.skillSurfacesChecks({ skillDir: dirname(ports.assetsDir) }));
}

function statusContextSplit(ports, loaded) {
  return asLines(loaded.statusContextSplitChecks({ root: ports.repoRoot ?? ports.cwd, accountHome: ports.account ?? null }));
}

function originOverride(ports) {
  if (!gitWorks(ports.exec)) return undefined;
  const found = ports.exec.run("git", ["config", "--show-origin", "--get", "remote.origin.url"], { cwd: ports.cwd });
  return found.status === 0 ? { worktreeOriginDiffers: /^file:\S*config\.worktree\s/.test(found.stdout) } : undefined;
}

function worktrees(ports, loaded) {
  const repository = originOverride(ports);
  const found = loaded.worktreesLeasesChecks({ repository, home: ports.home, env: ports.env, identity: ports.identity ?? undefined });
  return asLines(repository === undefined ? found.filter((entry) => entry.id !== "worktree-origin") : found);
}

export const LEGACY = Object.freeze({
  "authority-core": withHome(authority),
  "config-registry": withHome(configRegistry),
  "core-seams": withHome(filesystem),
  "init-harness": initHarness,
  "naming-engine": withHome(naming),
  "outcomes-attention": withHome(outcomes),
  "request-layer": withHome(requestLayer),
  "secrets-controls": withHome(secrets),
  "skill-surfaces": skillSurfaces,
  "status-context-split": statusContextSplit,
  "work-items": workItems,
  "worktrees-leases": withHome(worktrees),
});
