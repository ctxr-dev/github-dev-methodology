import { sameHolder } from "../leases/holder.mjs";
import { openKit } from "./command.mjs";
import { leaseForPath } from "./repository.mjs";

const HELD = "held";

export function heldLeaseOf(ctx) {
  const { kit } = openKit(ctx);
  if (kit === undefined) return null;
  const { repository } = kit;
  const mine = kit.chains.summary(repository.identity)
    .map(({ head }) => head)
    .filter((head) => head !== null && head.state === HELD && sameHolder(head, kit.holder));
  return leaseForPath(mine, { path: repository.root, commonDir: repository.commonDir });
}
