import { homedir } from "node:os";
import { protectedVerdict, loadProtectedFacts } from "../core/authority/protected.mjs";
import { UPSTREAM_TARGET } from "../core/ports.mjs";
import { loadKey } from "../core/secrets/allow.mjs";
import { forkUrlIds, urlIdentity } from "../core/secrets/scanrecord.mjs";
import { readRegularFile } from "./hook-files.mjs";
import { scopeBudgetMs } from "./hook-providers.mjs";
import { repositoryHoldsPin } from "./hook-repo.mjs";
import { sharedAtomicOf } from "./probe.mjs";
import { createOutbound } from "./secret-hooks.mjs";
import { targetConfigsOf } from "./target-state.mjs";
import { resolveState } from "./state.mjs";

function patternsOf(ports) {
  if (!Array.isArray(ports.patterns)) throw new Error("calmer: the hook needs the guard patterns of the provider registry");
  return ports.patterns;
}

const forkIdentitiesOf = (ports) => () => forkUrlIds({ home: ports.home, atomic: sharedAtomicOf(), key: loadKey(ports.home), repo: UPSTREAM_TARGET });

const forkHomeOf = (ports, protectedFacts) => (typeof ports.home === "string" ? ports.home : protectedFacts.calmerHome);

const userHomeOf = (env) => (typeof env?.HOME === "string" && env.HOME !== "" ? env.HOME : homedir());

export function buildDecideContext({ client, call, ports, env, secretsOn, state }) {
  const resolved = state ?? resolveState({ home: ports.home, cwd: call.cwd, ports });
  const protectedFacts = ports.protectedFacts ?? loadProtectedFacts({ account: ports.account, env, cwd: call.cwd ?? undefined, ...(ports.realpath === undefined ? {} : { realpath: ports.realpath }) });
  const config = { setUp: resolved.setUp, permissions: resolved.permissions };
  const scopeBudget = scopeBudgetMs(ports);
  return {
    client,
    cap: { mode: call.mode, hasUI: call.hasUI },
    config,
    targetConfigs: targetConfigsOf({ home: ports.home, cwd: call.cwd, ports, base: config, text: call.kind === "shell" ? call.text : undefined }),
    patterns: patternsOf(ports),
    markers: ports.markers ?? [],
    lease: ports.lease ?? null,
    cwd: call.cwd,
    home: userHomeOf(env),
    calmerRepo: repositoryHoldsPin(call.cwd),
    readFile: readRegularFile,
    calmerScript: ports.script,
    exec: ports.exec,
    protectedFacts,
    protectedVerdict,
    forkIdentities: forkIdentitiesOf({ ...ports, home: forkHomeOf(ports, protectedFacts) }),
    identifyRemote: urlIdentity,
    ports: { readScript: ports.readScript ?? readRegularFile, readGitAliases: ports.readGitAliases ?? (() => null), readGhAliases: ports.readGhAliases ?? (() => null), cwd: call.cwd },
    ...(ports.scopeFacts === undefined ? {} : { scopeFacts: ports.scopeFacts }),
    ...(scopeBudget === null ? {} : { maxWaitMs: scopeBudget }),
    ...(ports.gitFacts === undefined ? {} : { gitFacts: ports.gitFacts }),
    ...(ports.refFacts === undefined ? {} : { refFacts: ports.refFacts }),
    ...(ports.worktreeRoots === undefined ? {} : { worktreeRoots: ports.worktreeRoots }),
    ...(ports.previewGate === undefined ? {} : { previewGate: ports.previewGate }),
    ...(secretsOn ? { outbound: createOutbound({ client, ports }) } : {}),
  };
}
