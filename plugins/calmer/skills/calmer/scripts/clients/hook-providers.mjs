import { BRANCHES_ONLY, hostsOf, productionRegistry, scopeFactsOf, staticGuardPatterns } from "../bootstrap.mjs";
import { productionTransport } from "../bootstrap/production-ports.mjs";
import { LIMITS } from "../core/request/timing.mjs";
import { sharedAtomicOf } from "./probe.mjs";

export const DEADLINE_MARGIN_MS = 1000;

const noFacts = async () => null;
const sendableBy = (masker) => (masker === undefined ? undefined : (text, context) => masker.assertSendable(text, context));

export function scopeBudgetMs({ startedAt, deadlineMs, now }) {
  if (typeof startedAt !== "number" || typeof deadlineMs !== "number" || typeof now !== "function") return null;
  return Math.max(0, startedAt + deadlineMs - now() - DEADLINE_MARGIN_MS);
}

const transportOf = ({ ports, env, identity, exec, budgetMs }) => productionTransport({ home: ports.home, host: identity.host, env, atomic: sharedAtomicOf(), exec, budgetMs, assertSendable: sendableBy(ports.masker) });

const scopeLimitMs = (ports) => Math.min(scopeBudgetMs(ports) ?? LIMITS.hookMaxWaitMs, LIMITS.hookMaxWaitMs);

function openScopeFacts({ providers, ports, state, env, identity }) {
  const transport = transportOf({ ports, env, identity, exec: ports.exec, budgetMs: scopeLimitMs(ports) });
  return scopeFactsOf({ registry: providers, identity, config: state.effective, transport }) ?? noFacts;
}

function scopeFactsReader({ providers, ports, state, env }) {
  const identity = state.identity ?? null;
  if (identity === null) return undefined;
  let read;
  return async (target) => {
    read ??= openScopeFacts({ providers, ports, state, env, identity });
    return read(target);
  };
}

export async function providerPortsOf({ ports, state, env }) {
  const providers = ports.providers ?? (await productionRegistry());
  return {
    patterns: ports.patterns ?? staticGuardPatterns(providers),
    scopeFacts: ports.scopeFacts ?? scopeFactsReader({ providers, ports, state, env }),
  };
}

export async function driftMembersOf({ ports, state, env, exec }) {
  const identity = state.identity ?? null;
  const providers = identity === null ? [] : (ports.providers ?? (await productionRegistry()));
  const entry = identity === null ? undefined : providers.find((candidate) => hostsOf(candidate, state.effective).includes(identity.host));
  if (entry === undefined) return { contracts: [], probes: [] };
  const provider = entry.create({ identity, config: state.effective, transport: transportOf({ ports, env, identity, exec }) });
  return { contracts: provider.contracts(), probes: state.profile === BRANCHES_ONLY ? [] : provider.probes() };
}
