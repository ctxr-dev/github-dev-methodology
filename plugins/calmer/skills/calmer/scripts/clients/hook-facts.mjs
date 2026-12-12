import { resolve } from "node:path";
import { gitRefFacts } from "../core/authority/ref-facts.mjs";
import { previewGateOf } from "./hook-gate.mjs";
import { gitReader } from "./hook-git.mjs";
import { leaseBook } from "./hook-leases.mjs";

const whereOf = (cwd, dirs) => dirs.reduce((base, dir) => resolve(base, dir), cwd);
const canRead = ({ reader, cwd }) => reader !== null && typeof cwd === "string";

function lazily(read) {
  let result;
  let done = false;
  return () => {
    if (!done) {
      done = true;
      try {
        result = read();
      } catch {
        result = null;
      }
    }
    return result;
  };
}

function leaseOf(parts) {
  const branch = lazily(() => {
    if (!canRead(parts)) return null;
    const folder = parts.reader.folderAt(parts.cwd);
    return folder === null ? null : (parts.leases.leaseAt(folder)?.branch ?? null);
  });
  return Object.freeze({ get branch() { return branch(); } });
}

function gitFactsOf(parts) {
  return (dirs = []) => {
    if (!canRead(parts)) return null;
    const where = whereOf(parts.cwd, dirs);
    const folder = parts.reader.folderAt(where);
    if (folder === null) return null;
    return { branch: folder.branch, defaultBranch: parts.reader.defaultBranchAt(where), leased: parts.leases.leaseAt(folder) !== null, detached: folder.branch === null, remoteReading: (operand) => parts.reader.remoteAt(where, operand) };
  };
}

function refFactsOf(parts) {
  return (dirs = []) => {
    if (!canRead(parts)) throw new Error("calmer: the ref facts need a folder that git can read");
    const leaseState = (branch, where) => {
      const folder = parts.reader.folderAt(where);
      if (folder === null) throw new Error("calmer: the lease of a branch cannot be read outside a work tree");
      return parts.leases.stateOf(branch, folder.commonDir);
    };
    return gitRefFacts({ git: (args, where) => parts.reader.run(where, args), cwd: parts.cwd, leaseState })(dirs);
  };
}

function once(read) {
  let result = null;
  return () => (result ??= read());
}

function worktreeRootsOf(parts) {
  const roots = once(() => parts.leases.rootsAt(parts.cwd));
  return Object.freeze({ get leased() { return roots().leased; }, get main() { return roots().main; } });
}

export function hookFactPorts({ client, call, ports, state }) {
  const parts = { reader: gitReader({ exec: ports.exec, ports }), leases: leaseBook({ ports, client, sessionId: call.sessionId, agentKind: call.agentKind, parentId: call.parentSessionId }), cwd: call.cwd };
  return {
    lease: ports.lease ?? leaseOf(parts),
    gitFacts: ports.gitFacts ?? gitFactsOf(parts),
    refFacts: ports.refFacts ?? refFactsOf(parts),
    worktreeRoots: ports.worktreeRoots ?? worktreeRootsOf(parts),
    previewGate: ports.previewGate ?? previewGateOf({ client, call, ports, state }),
  };
}
