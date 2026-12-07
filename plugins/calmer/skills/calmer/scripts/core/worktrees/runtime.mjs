import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createExec } from "../exec.mjs";
import { createFsAtomic, loadSinks } from "../fs-atomic.mjs";
import { rootSessionOf } from "../leases/holder.mjs";
import { renderText } from "../naming/modes.mjs";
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

const terminalSession = (ppid) => mainSession("unknown", `terminal-${ppid}`);

function clientSessionFromEnvironment({ env, ancestor = () => null }) {
  const present = SESSION_VARIABLES.filter(({ name }) => filled(env[name]));
  if (present.length === 0) return null;
  const nearest = present.length === 1 ? present[0] : (present.find(({ client }) => client === ancestor()) ?? present[0]);
  return nearest.client === "omp" ? ompSession(env) : mainSession(nearest.client, env[nearest.name]);
}

export function sessionFromEnvironment({ env, ancestor = () => null, ppid = process.ppid }) {
  return clientSessionFromEnvironment({ env, ancestor }) ?? terminalSession(ppid);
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

const trackerStore = (ctx) => (ctx.profile === "branches-only" ? null : (ctx.workItems ?? null));

function trackerClaims(ctx) {
  return Object.freeze({
    claim: async (number, options = {}) => {
      const store = trackerStore(ctx);
      return store === null ? null : store.claim(number, { ...options, actor: actorOf(ctx) });
    },
  });
}

const trackerIssues = (ctx) => Object.freeze({ get: async (number) => (await trackerStore(ctx)?.get(number)) ?? null });

const branchRenderer = (config) => ({ key, type, title, existing }) => renderText("branch", config("naming.branch"), { key, type, title }, { key, existing });

export function runtimeOf(ctx = {}) {
  if (ctx.runtime !== undefined) return { runtime: ctx.runtime };
  const accountHome = ctx.accountHome ?? accountFolder();
  const home = ctx.home ?? calmerHome(accountHome);
  if (home === null || home === undefined) return { failure: { exit: EXIT.usage, lines: [NO_HOME_MESSAGE], errors: [{ message: NO_HOME_MESSAGE }] } };
  const cwd = ctx.cwd ?? process.cwd();
  const env = ctx.env ?? process.env;
  const exec = ctx.exec ?? createExec({ home });
  const atomic = ctx.atomic ?? createFsAtomic({ sinks: loadSinks(SINKS_DIR), masker: ctx.masker });
  const clientSession = givenSession(ctx.session) ?? clientSessionFromEnvironment({ env, ancestor: () => exec.clientAncestor?.() ?? null });
  const session = clientSession ?? terminalSession(process.ppid);
  const config = configFeed(ctx, { home, cwd, exec, atomic, registry: ctx.registry, profiles: ctx.profiles, identity: ctx.identity });
  return {
    runtime: {
      home, cwd, env, accountHome, exec, atomic, session, clientSession, config,
      masker: ctx.masker,
      fsType: ctx.fsType,
      now: clockOf(ctx.now),
      evidence: ctx.evidence,
      claims: ctx.claims ?? trackerClaims(ctx),
      issues: ctx.issues ?? trackerIssues(ctx),
      contextPack: ctx.contextPack,
      get login() { return ctx.login; },
      get keyPattern() { return ctx.keyPattern ?? config("naming.key_pattern") ?? undefined; },
      branchFor: ctx.branchFor ?? branchRenderer(config),
    },
  };
}
