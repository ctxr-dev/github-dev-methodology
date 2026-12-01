import { readFileSync, statSync } from "node:fs";
import { protectedVerdict, loadProtectedFacts } from "../core/authority/protected.mjs";
import { guardPatterns } from "../providers/github/guard/index.mjs";
import { createOutbound } from "./secret-hooks.mjs";
import { resolveState } from "./state.mjs";

const MAX_SCRIPT_BYTES = 1024 * 1024;

export function readRegularFile(path) {
  try {
    const stat = statSync(path);
    if (!stat.isFile() || stat.size > MAX_SCRIPT_BYTES) return { kind: "unreadable" };
    return { kind: "file", text: readFileSync(path, "utf8") };
  } catch {
    return { kind: "unreadable" };
  }
}

export function buildDecideContext({ client, call, ports, env, secretsOn, state }) {
  const resolved = state ?? resolveState({ home: ports.home, cwd: call.cwd, ports });
  const protectedFacts = ports.protectedFacts ?? loadProtectedFacts({ account: ports.account, env, cwd: call.cwd ?? undefined, ...(ports.realpath === undefined ? {} : { realpath: ports.realpath }) });
  return {
    client,
    cap: { mode: call.mode, hasUI: call.hasUI },
    config: { setUp: resolved.setUp, permissions: resolved.permissions },
    patterns: ports.patterns ?? guardPatterns(),
    markers: ports.markers ?? [],
    lease: ports.lease ?? null,
    cwd: call.cwd,
    calmerScript: ports.script,
    protectedFacts,
    protectedVerdict,
    ports: { readScript: ports.readScript ?? readRegularFile, readGitAliases: ports.readGitAliases ?? (() => null), readGhAliases: ports.readGhAliases ?? (() => null), cwd: call.cwd },
    ...(ports.scopeFacts === undefined ? {} : { scopeFacts: ports.scopeFacts }),
    ...(ports.gitFacts === undefined ? {} : { gitFacts: ports.gitFacts }),
    ...(ports.previewGate === undefined ? {} : { previewGate: ports.previewGate }),
    ...(secretsOn ? { outbound: createOutbound({ client, ports }) } : {}),
  };
}
