import { readFileSync } from "node:fs";
import { createExec } from "../core/exec.mjs";
import { accountFolder, calmerHome } from "../core/paths.mjs";
import { fileURLToPath } from "node:url";
import { decide, decideSecretsOnly } from "../core/authority/decide.mjs";
import { judgeFence } from "../core/fence/index.mjs";
import { ADAPTERS } from "./detect.mjs";
import { engineCalls, normalizeCall } from "./call.mjs";
import { buildDecideContext } from "./context.mjs";
import { cappedState } from "./drift-cap.mjs";
import { hookFactPorts } from "./hook-facts.mjs";
import { hookExec } from "./hook-git.mjs";
import { payloadVerdict } from "./hook-payload.mjs";
import { providerPortsOf } from "./hook-providers.mjs";
import { exceedsLimits, limitAnswer } from "./limits.mjs";
import { isBareCall, recordProof } from "./probe.mjs";
import { REASONS } from "./reasons.mjs";
import { resultOut } from "./result.mjs";
import { judgeSecrets } from "./secret-hooks.mjs";
import { sessionOut } from "./session.mjs";
import { resolveState } from "./state.mjs";
import { hookSwitches } from "./switches.mjs";

export const CALMER_SCRIPT = fileURLToPath(new URL("../calmer.mjs", import.meta.url));
export const DEFAULT_DEADLINE_MS = 40000;

function withPorts(ports, env, payload) {
  const account = ports.account ?? accountFolder();
  const home = ports.home !== undefined ? ports.home : calmerHome(account);
  const now = ports.now ?? Date.now;
  const resolved = {
    ...ports,
    account,
    home,
    now,
    script: ports.script ?? CALMER_SCRIPT,
    startedAt: ports.startedAt ?? now(),
    deadlineMs: ports.deadlineMs ?? DEFAULT_DEADLINE_MS,
    switches: ports.switches ?? hookSwitches({ home, now: now() }),
    env: ports.env ?? env,
    cwd: ports.cwd ?? (typeof payload?.cwd === "string" && payload.cwd !== "" ? payload.cwd : process.cwd()),
    hasUI: ports.hasUI ?? payload?.has_ui === true,
    readFile: ports.readFile ?? readFileSync,
    exec: ports.exec ?? (typeof home === "string" ? createExec({ home }) : undefined),
  };
  return { ...resolved, exec: hookExec(resolved.exec, resolved) };
}

const answerOf = (verdict) => ({ d: verdict.decision, r: verdict.reason });
const wasAsked = (verdict) => verdict.decision === "ask" || verdict.asked === true;

const PAUSED_STATE = Object.freeze({ setUp: false, permissions: Object.freeze({}) });

async function judgeCalls(decider, { client, call, ports, env, state, secretsOn }) {
  for (const engine of engineCalls(call)) {
    const context = buildDecideContext({ client, call, ports, env, secretsOn, state });
    const verdict = await decider(engine, context);
    if (verdict.decision !== "allow") return { answer: answerOf(verdict), asked: wasAsked(verdict) };
  }
  return null;
}

const judgeLocks = (args) => judgeCalls(decide, { ...args, secretsOn: args.ports.switches.secrets.active !== true });

async function judgeSends({ client, call, ports, env }) {
  if (ports.switches.secrets.active === true) return null;
  const { patterns } = await providerPortsOf({ ports, state: PAUSED_STATE, env });
  return judgeCalls(decideSecretsOnly, { client, call, ports: { ...ports, patterns }, env, state: PAUSED_STATE, secretsOn: true });
}

async function secretVerdict({ client, payload, call, ports }) {
  if (ports.switches.secrets.active === true) return null;
  const secret = await judgeSecrets({ client, payload, call, ports });
  return secret === null ? null : { d: secret.d, r: secret.r };
}

async function denyProbe({ client, adapter, call, payload, env, ports }) {
  await recordProof({ home: ports.home, client, version: adapter.version(env, ports), call: payload.tool_use_id });
  return { d: "deny", r: REASONS.probe };
}

async function preToolUse({ client, adapter, payload, env, ports }) {
  const call = normalizeCall(adapter, payload, env);
  if (isBareCall(call.text, "probe", ports.script)) return denyProbe({ client, adapter, call, payload, env, ports });
  if (exceedsLimits(call)) {
    if (call.kind === "shell") return { d: "deny", r: REASONS.tooLarge };
    return limitAnswer(client, call.mode, "too-large", REASONS.tooLarge);
  }
  const malformed = await payloadVerdict({ client, call, payload, ports });
  if (malformed !== null) return malformed;
  const paused = ports.switches.guard.active === true;
  const read = paused ? null : resolveState({ home: ports.home, cwd: call.cwd, ports });
  const state = read === null ? null : await cappedState({ state: read, client, ports, env });
  if (state !== null) {
    ports.config = state.effective;
    Object.assign(ports, await providerPortsOf({ ports, state, env }), hookFactPorts({ client, call, ports, state }));
    const locked = await judgeLocks({ client, call, ports, env, state });
    if (locked?.asked === true) {
      const found = await secretVerdict({ client, payload, call, ports });
      return found?.d === "deny" ? found : locked.answer;
    }
    if (locked !== null) return locked.answer;
    const fenced = client === "codex" ? null : await judgeFence({ client, payload, call, ports });
    if (fenced !== null) return { d: fenced.d, r: fenced.r };
  }
  const sent = paused ? await judgeSends({ client, call, ports, env }) : null;
  const secret = await secretVerdict({ client, payload, call, ports });
  if (secret?.d === "deny") return secret;
  if (sent !== null) return sent.answer;
  if (secret !== null) return secret;
  return isBareCall(call.text, "doctor", ports.script) ? { d: "allow", k: "doctor" } : { d: "allow" };
}

async function settled(answering, exec) {
  const answer = await answering;
  exec?.settled?.();
  return answer;
}

export async function runHook({ client, event, payload, env = {}, ports = {} }) {
  const adapter = ADAPTERS[client];
  if (adapter === undefined) throw new Error(`calmer: no adapter for the client "${client}"`);
  const resolved = withPorts(ports, env, payload);
  if (event === "PreToolUse") return settled(preToolUse({ client, adapter, payload, env, ports: resolved }), resolved.exec);
  if (event === "PostToolUse" || event === "PostToolUseFailure") return { out: await resultOut({ client, event, payload, adapter, ports: resolved }) };
  if (event === "SessionStart") return { out: await sessionOut({ client, adapter, payload, env, ports: resolved }) };
  throw new Error(`calmer: unknown hook event "${event}"`);
}
