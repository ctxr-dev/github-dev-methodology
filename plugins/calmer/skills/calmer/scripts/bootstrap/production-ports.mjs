import { UPSTREAM_METHODS, UPSTREAM_TARGET } from "../core/ports.mjs";
import { readLogin } from "../providers/github/login.mjs";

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

export const productionLogin = (identity, exec) => (identity === undefined || identity === null ? undefined : readLogin(exec(), identity.host));

export function productionTransport({ home, host, env = process.env, atomic, exec = null, makeScheduler = null, assertSendable, budgetMs = null, fast = false }) {
  return lazyTransport(async () => {
    const { boundedExec, createExec } = await import("../core/exec.mjs");
    const { createLoginScheduler } = await import("../core/request/scheduler.mjs");
    const { createTransport } = await import("../providers/github/transport.mjs");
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
    const { createGithubUpstream } = await import("../providers/github/upstream.mjs");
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
