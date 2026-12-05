import { protectedVerdict, loadProtectedFacts } from "../core/authority/protected.mjs";
import { readRegularFile } from "./hook-files.mjs";
import { scopeBudgetMs } from "./hook-providers.mjs";
import { repositoryHoldsPin } from "./hook-repo.mjs";
import { createOutbound } from "./secret-hooks.mjs";
import { resolveState } from "./state.mjs";

function patternsOf(ports) {
  if (!Array.isArray(ports.patterns)) throw new Error("calmer: the hook needs the guard patterns of the provider registry");
  return ports.patterns;
}

export function buildDecideContext({ client, call, ports, env, secretsOn, state }) {
  const resolved = state ?? resolveState({ home: ports.home, cwd: call.cwd, ports });
  const protectedFacts = ports.protectedFacts ?? loadProtectedFacts({ account: ports.account, env, cwd: call.cwd ?? undefined, ...(ports.realpath === undefined ? {} : { realpath: ports.realpath }) });
  const scopeBudget = scopeBudgetMs(ports);
  return {
    client,
    cap: { mode: call.mode, hasUI: call.hasUI },
    config: { setUp: resolved.setUp, permissions: resolved.permissions },
    patterns: patternsOf(ports),
    markers: ports.markers ?? [],
    lease: ports.lease ?? null,
    cwd: call.cwd,
    calmerRepo: repositoryHoldsPin(call.cwd),
    readFile: readRegularFile,
    calmerScript: ports.script,
    exec: ports.exec,
    protectedFacts,
    protectedVerdict,
    ports: { readScript: ports.readScript ?? readRegularFile, readGitAliases: ports.readGitAliases ?? (() => null), readGhAliases: ports.readGhAliases ?? (() => null), cwd: call.cwd },
    ...(ports.scopeFacts === undefined ? {} : { scopeFacts: ports.scopeFacts }),
    ...(scopeBudget === null ? {} : { maxWaitMs: scopeBudget }),
    ...(ports.gitFacts === undefined ? {} : { gitFacts: ports.gitFacts }),
    ...(ports.refFacts === undefined ? {} : { refFacts: ports.refFacts }),
    ...(ports.previewGate === undefined ? {} : { previewGate: ports.previewGate }),
    ...(secretsOn ? { outbound: createOutbound({ client, ports }) } : {}),
  };
}
