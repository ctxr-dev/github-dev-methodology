import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isatty } from "node:tty";
import { fileURLToPath } from "node:url";
import { ASSETS_DIR } from "../config/context.mjs";
import { identityFeed } from "../config/identity-feed.mjs";
import { ConfigError, readLayers } from "../config/layers.mjs";
import { createExec } from "../exec.mjs";
import { createFsAtomic, loadSinks } from "../fs-atomic.mjs";
import { firstRecordPs, probeAncestor } from "../init/records.mjs";
import { accountFolder, defaultHome, readSentinel, toolPathsFile } from "../paths.mjs";
import { loadRegistry } from "../registry/load.mjs";

export const SCRIPT_PATH = join(dirname(fileURLToPath(import.meta.url)), "../../calmer.mjs");
const PLUGIN_LEVELS_UP = 4;

const lazy = (make) => {
  let box;
  return () => (box ??= { value: make() }).value;
};

function accountOrNull() {
  try {
    return accountFolder();
  } catch {
    return null;
  }
}

export const pluginRootOf = (scriptPath) => Array.from({ length: PLUGIN_LEVELS_UP }).reduce((path) => dirname(path), scriptPath);

function findAncestor({ account, env, exec, recorded }) {
  if (recorded) return exec.clientAncestor();
  const first = firstRecordPs({ pathValue: env.PATH ?? "" });
  return first === null || account === null ? null : probeAncestor({ home: defaultHome(account), env, psPath: first.path });
}

function readLayersSafely({ home, identity, atomic, registry }) {
  if (home === null) return { layers: [], error: null };
  try {
    return { layers: readLayers({ home, identity, atomic, registry }), error: null };
  } catch (error) {
    if (error instanceof ConfigError) return { layers: [], error };
    throw error;
  }
}

function withHiddenMembers(ports, ctx) {
  const hidden = Object.getOwnPropertyNames(ctx).filter((name) => !Object.prototype.propertyIsEnumerable.call(ctx, name) && !(name in ports));
  const forwarded = (name) => ({ get: () => ctx[name], enumerable: false, configurable: true });
  return Object.defineProperties(ports, Object.fromEntries(hidden.map((name) => [name, forwarded(name)])));
}

export function doctorPorts(ctx = {}, { all = ctx.all === true, acceptRules = false } = {}) {
  const env = ctx.env ?? process.env;
  const account = ctx.account !== undefined ? ctx.account : accountOrNull();
  const sentinel = lazy(() => (account === null ? { state: "missing", path: null, home: null } : readSentinel(account)));
  const home = lazy(() => (ctx.home !== undefined ? ctx.home : sentinel().state === "ok" ? sentinel().home : null));
  const atomic = lazy(() => ctx.atomic ?? createFsAtomic({ sinks: loadSinks(join(ASSETS_DIR, "sinks")) }));
  const exec = lazy(() => ctx.exec ?? createExec({ home: home(), env }));
  const registry = lazy(() => ctx.registry ?? loadRegistry(join(ASSETS_DIR, "registry")));
  const cwd = ctx.cwd ?? process.cwd();
  const feed = lazy(() => {
    try {
      return identityFeed({ exec: exec(), cwd });
    } catch (error) {
      if (error?.name === "ExecRefused") return null;
      throw error;
    }
  });
  const identity = lazy(() => (ctx.identity !== undefined ? ctx.identity : (feed()?.identity ?? null)));
  const scriptPath = ctx.scriptPath ?? SCRIPT_PATH;
  return withHiddenMembers({
    ...ctx,
    env,
    account,
    cwd,
    scriptPath,
    pluginRoot: ctx.pluginRoot ?? pluginRootOf(scriptPath),
    assetsDir: ctx.assetsDir ?? ASSETS_DIR,
    now: ctx.now ?? Date.now(),
    isTerminal: ctx.isTerminal ?? (isatty(0) && isatty(1)),
    all: all === true,
    acceptRules: acceptRules === true,
    read: ctx.read ?? readFileSync,
    exists: ctx.exists ?? existsSync,
    clients: ctx.clients instanceof Map ? ctx.clients : new Map(),
    client: ctx.client ?? null,
    get sentinel() {
      return sentinel();
    },
    get home() {
      return home();
    },
    get atomic() {
      return atomic();
    },
    get exec() {
      return exec();
    },
    get registry() {
      return registry();
    },
    get identity() {
      return identity();
    },
    get repoRoot() {
      return ctx.repoRoot !== undefined ? ctx.repoRoot : (feed()?.root ?? null);
    },
    get layersRead() {
      return ctx.layersRead ?? readLayersSafely({ home: home(), identity: identity(), atomic: atomic(), registry: registry() });
    },
    get ancestor() {
      if (ctx.ancestor !== undefined) return ctx.ancestor;
      const recorded = home() !== null && atomic().readKind("tool-paths", toolPathsFile(home())).status === "ok";
      return findAncestor({ account, env, exec: exec(), recorded });
    },
  }, ctx);
}
