import { basename, dirname, sep } from "node:path";
import { liveHeads } from "../core/fence/leases.mjs";
import { holderOf, sameHolder } from "../core/leases/holder.mjs";
import { leaseForPath, real } from "../core/worktrees/repository.mjs";

const HELD = "held";

const mainOf = (head) => {
  const common = real(head.common_dir);
  return basename(common) === ".git" ? dirname(common) : null;
};
const within = (root, path) => path === root || path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`);

function rootsOf(held, cwd) {
  const where = typeof cwd === "string" ? real(cwd) : null;
  const owner = where === null ? undefined : held.find((head) => [real(head.path), mainOf(head)].some((root) => root !== null && within(root, where)));
  return { leased: held.map((head) => real(head.path)), main: owner === undefined ? null : mainOf(owner) };
}

export function leaseBook({ ports, client, sessionId, agentKind, parentId }) {
  const holder = holderOf({ client, id: sessionId ?? "", agentKind, parentId });
  let heads = null;
  const live = () => (heads ??= typeof ports.home === "string" ? liveHeads(ports.home) : []);
  const heldByThisSession = () => live().filter((head) => head.state === HELD && sameHolder(head, holder));
  return Object.freeze({
    leaseAt: (folder) => leaseForPath(heldByThisSession(), { path: folder.root, commonDir: folder.commonDir }),
    stateOf: (branch, commonDir) => live().find((head) => head.branch === branch && real(head.common_dir) === commonDir)?.state ?? null,
    rootsAt: (cwd) => rootsOf(live().filter((head) => head.state === HELD), cwd),
  });
}
