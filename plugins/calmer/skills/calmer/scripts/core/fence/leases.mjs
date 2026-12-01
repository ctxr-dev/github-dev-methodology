import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { checkRecord, epochOfFileName } from "../leases/record.mjs";
import { homeTree } from "../paths.mjs";

const MAX_DEPTH = 6;
const RELEASED = "released";

function entries(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function validRecord(file, epoch) {
  try {
    const record = JSON.parse(readFileSync(file, "utf8"));
    return checkRecord(record, { epoch }).length === 0 ? record : null;
  } catch {
    return null;
  }
}

function headOf(dir, chain) {
  for (const { name, epoch } of chain.sort((a, b) => b.epoch - a.epoch)) {
    const record = validRecord(join(dir, name), epoch);
    if (record !== null) return record;
  }
  return null;
}

function collect(dir, depth, heads) {
  const items = entries(dir);
  const chain = items.filter((item) => item.isFile()).map((item) => ({ name: item.name, epoch: epochOfFileName(item.name) })).filter((item) => item.epoch !== null);
  if (chain.length > 0) {
    const head = headOf(dir, chain);
    if (head !== null) heads.push(head);
    return;
  }
  if (depth >= MAX_DEPTH) return;
  for (const item of items.filter((entry) => entry.isDirectory())) collect(join(dir, item.name), depth + 1, heads);
}

export function liveHeads(home) {
  const heads = [];
  collect(homeTree(home).leases, 0, heads);
  return heads.filter((head) => head.state !== RELEASED);
}
