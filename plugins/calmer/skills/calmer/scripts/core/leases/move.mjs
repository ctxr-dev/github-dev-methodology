import { join } from "node:path";
import { assertLeaseWriteAllowed } from "../doctor-checks/core-seams.mjs";
import { removeGoneMarkers } from "./chain.mjs";
import { encodeRecord, epochFileName, refuseTokenShaped } from "./record.mjs";

const MID_FLIGHT = Object.freeze(["creating", "pruning"]);
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

function clashes(source, target) {
  if (target.records.length === 0) return false;
  const overlap = target.records.filter((record) => source.some((mine) => mine.epoch === record.epoch));
  return overlap.length === 0 || overlap.some((record) => !same(record, source.find((mine) => mine.epoch === record.epoch)));
}

export function planChainMove({ chains, home, fsType }, { from, to, rewritePath }) {
  const plan = [];
  const refusals = [];
  for (const key of chains.keys(from)) {
    const source = chains.read(chains.dirOf(from, key));
    if (source.records.length === 0) continue;
    if (MID_FLIGHT.includes(source.head.state)) {
      refusals.push({ key, kind: "busy", state: source.head.state });
      continue;
    }
    const records = source.records.map((record) => ({ ...record, path: rewritePath(record.path) }));
    if (clashes(records, chains.read(chains.dirOf(to, key)))) refusals.push({ key, kind: "clash" });
    plan.push({ key, fromDir: chains.dirOf(from, key), toDir: chains.dirOf(to, key), records });
  }
  if (plan.length > 0) assertLeaseWriteAllowed(home, { fsType });
  return { plan, refusals };
}

export async function applyChainMove({ atomic, masker }, plan) {
  for (const item of plan) {
    for (const record of item.records) await refuseTokenShaped(record, masker);
    for (const record of [...item.records].reverse()) atomic.createExclusive("lease", join(item.toDir, epochFileName(record.epoch)), encodeRecord(record));
    for (const record of item.records) atomic.removeKind("lease", join(item.fromDir, epochFileName(record.epoch)));
    removeGoneMarkers(atomic, item.fromDir);
    atomic.removeEmptyDirKind("lease", item.fromDir);
  }
  return plan.map((item) => ({ key: item.key, epochs: item.records.length }));
}
