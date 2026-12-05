import { clientsLines } from "../doctor/clients.mjs";
import { configLines } from "../doctor/config-lines.mjs";
import { denyProofLines } from "../doctor/deny-proof.mjs";
import { environmentLines } from "../doctor/environment.mjs";
import { hooksLines } from "../doctor/hooks.mjs";
import { integrityLines } from "../doctor/integrity.mjs";
import { limitLines } from "../doctor/limits.mjs";
import { noBarrierLines } from "../doctor/no-barrier.mjs";
import { otherHookLines } from "../doctor/other-hooks.mjs";
import { pathDropLines } from "../doctor/pathdrops.mjs";
import { providerLines } from "../doctor/provider.mjs";
import { recordLines } from "../doctor/records.mjs";
import { sentinelLines, switchLines } from "../doctor/sentinel.mjs";

export function doctorChecks(ports) {
  return [
    ...hooksLines(ports), ...clientsLines(ports), ...recordLines(ports), ...sentinelLines(ports), ...switchLines(ports), ...configLines(ports), ...environmentLines(ports),
    ...integrityLines(ports), ...denyProofLines(ports), ...pathDropLines(ports), ...otherHookLines(ports), ...noBarrierLines(ports), ...limitLines(ports), ...providerLines(ports),
  ];
}
