import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createExec } from "../exec.mjs";
import { createFsAtomic, loadSinks } from "../fs-atomic.mjs";
import { rootSessionOf } from "../leases/holder.mjs";
import { EXIT } from "../output.mjs";
import { accountFolder, calmerHome } from "../paths.mjs";
import { configReader } from "./config-feed.mjs";

export const SINKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/sinks");

export const SESSION_VARIABLES = Object.freeze([
  { client: "claude", name: "CLAUDE_CODE_SESSION_ID" },
  { client: "codex", name: "CODEX_THREAD_ID" },
  { client: "omp", name: "PI_SESSION_ID" },
]);

export const NO_HOME_MESSAGE = "calmer: this account has no Calmer home yet: run calmer init first";

const filled = (value) => typeof value === "string" && value !== "";
const mainSession = (client, id) => ({ client, id, agentKind: "main", parentId: null });

function ompSession(env) {
  const parentId = rootSessionOf(env.PI_SESSION_FILE);
  return parentId === null ? mainSession("omp", env.PI_SESSION_ID) : { client: "omp", id: env.PI_SESSION_ID, agentKind: "sub", parentId };
}

export function sessionFromEnvironment({ env, ancestor = () => null, ppid = process.ppid }) {
  const present = SESSION_VARIABLES.filter(({ name }) => filled(env[name]));
  if (present.length === 0) return mainSession("unknown", `terminal-${ppid}`);
  const nearest = present.length === 1 ? present[0] : (present.find(({ client }) => client === ancestor()) ?? present[0]);
  return nearest.client === "omp" ? ompSession(env) : mainSession(nearest.client, env[nearest.name]);
}

function givenSession(value) {
  if (value !== null && typeof value === "object" && filled(value.id)) return { client: value.client ?? "unknown", id: value.id, agentKind: value.agentKind ?? "main", parentId: value.parentId ?? null };
  return filled(value) ? mainSession("unknown", value) : null;
}

const clockOf = (now) => (typeof now === "function" ? now : typeof now === "number" ? () => now : Date.now);

function configFeed(ctx, seams) {
  if (typeof ctx.config === "function") return ctx.config;
  const resolved = configReader(seams);
  const given = ctx.config !== null && typeof ctx.config === "object" ? ctx.config : {};
  return (key) => (Object.hasOwn(given, key) ? given[key] : resolved(key));
}

const actorOf = (ctx) => (ctx.client === null ? "human" : "agent");

function trackerClaims(ctx) {
  return Object.freeze({
    claim: async (number, options = {}) => {
      const store = ctx.profile === "branches-only" ? null : ctx.workItems;
      return store === null || store === undefined ? null : store.claim(number, { ...options, actor: actorOf(ctx) });
    },
  });
}

export function runtimeOf(ctx = {}) {
  if (ctx.runtime !== undefined) return { runtime: ctx.runtime };
  const accountHome = ctx.accountHome ?? accountFolder();
  const home = ctx.home ?? calmerHome(accountHome);
  if (home === null || home === undefined) return { failure: { exit: EXIT.usage, lines: [NO_HOME_MESSAGE], errors: [{ message: NO_HOME_MESSAGE }] } };
  const cwd = ctx.cwd ?? process.cwd();
  const env = ctx.env ?? process.env;
  const exec = ctx.exec ?? createExec({ home });
  const atomic = ctx.atomic ?? createFsAtomic({ sinks: loadSinks(SINKS_DIR), masker: ctx.masker });
  const session = givenSession(ctx.session) ?? sessionFromEnvironment({ env, ancestor: () => exec.clientAncestor?.() ?? null });
  return {
    runtime: {
      home, cwd, env, accountHome, exec, atomic, session,
      masker: ctx.masker,
      fsType: ctx.fsType,
      now: clockOf(ctx.now),
      config: configFeed(ctx, { home, cwd, exec, atomic, registry: ctx.registry, profiles: ctx.profiles, identity: ctx.identity }),
      evidence: ctx.evidence,
      claims: ctx.claims ?? trackerClaims(ctx),
      contextPack: ctx.contextPack,
      login: ctx.login,
      keyPattern: ctx.keyPattern,
      branchFor: ctx.branchFor,
    },
  };
}
