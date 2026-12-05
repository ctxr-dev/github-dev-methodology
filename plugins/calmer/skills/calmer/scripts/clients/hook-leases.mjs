import { liveHeads } from "../core/fence/leases.mjs";
import { holderOf, sameHolder } from "../core/leases/holder.mjs";
import { leaseForPath, real } from "../core/worktrees/repository.mjs";

const HELD = "held";

export function leaseBook({ ports, client, sessionId, agentKind, parentId }) {
  const holder = holderOf({ client, id: sessionId ?? "", agentKind, parentId });
  let heads = null;
  const live = () => (heads ??= typeof ports.home === "string" ? liveHeads(ports.home) : []);
  const heldByThisSession = () => live().filter((head) => head.state === HELD && sameHolder(head, holder));
  return Object.freeze({
    leaseAt: (folder) => leaseForPath(heldByThisSession(), { path: folder.root, commonDir: folder.commonDir }),
    stateOf: (branch, commonDir) => live().find((head) => head.branch === branch && real(head.common_dir) === commonDir)?.state ?? null,
  });
}
