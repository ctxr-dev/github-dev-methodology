import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { assertLeaseWriteAllowed } from "../doctor-checks/core-seams.mjs";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { leaseChainDir } from "../paths.mjs";
import { LeaseError, checkRecord, encodeRecord, epochFileName, epochOfFileName, refuseTokenShaped } from "./record.mjs";

export const chainsDir = (home, identity) => dirname(leaseChainDir(home, identity, "key"));

function epochFiles(dir) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names.map((name) => ({ name, epoch: epochOfFileName(name) })).filter((item) => item.epoch !== null).sort((a, b) => a.epoch - b.epoch);
}

const GONE_FILE = /^gone-[1-9]\d{0,8}\.json$/;
const goneFileName = (epoch) => `gone-${epoch}.json`;

export function removeGoneMarkers(atomic, dir) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names.filter((item) => GONE_FILE.test(item))) atomic.removeKind("lease", join(dir, name));
}

export function createChains({ atomic, home, fsType, masker }) {
  function quarantineInvalid(file) {
    const digest = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8);
    atomic.copyFileKind("lease-quarantine", file, `${file}.invalid-${digest}`);
    atomic.removeKind("lease", file);
  }

  function read(dir) {
    const records = [];
    const quarantined = [];
    for (const { name, epoch } of epochFiles(dir)) {
      const file = join(dir, name);
      const stored = atomic.readKind("lease", file);
      if (stored.status === "missing") continue;
      if (stored.status === "corrupt") {
        quarantined.push({ file, reason: "the file could not be parsed", movedTo: stored.movedTo });
        continue;
      }
      const problems = checkRecord(stored.value, { epoch });
      if (problems.length > 0) {
        quarantineInvalid(file);
        quarantined.push({ file, reason: problems[0] });
        continue;
      }
      records.push(stored.value);
    }
    return { dir, records, head: records.at(-1) ?? null, quarantined };
  }

  async function append(dir, { head, record }) {
    const expected = (head?.epoch ?? 0) + 1;
    if (record.epoch !== expected) throw new LeaseError(`the record has epoch ${record.epoch} but the head asks for ${expected}`);
    assertLeaseWriteAllowed(home, { fsType });
    await refuseTokenShaped(record, masker);
    const made = atomic.createExclusive("lease", join(dir, epochFileName(record.epoch)), encodeRecord(record));
    return made.created ? { ok: true, record } : { ok: false, stale: true };
  }

  function keys(identity) {
    try {
      return readdirSync(chainsDir(home, identity), { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort();
    } catch {
      return [];
    }
  }

  const dirOf = (identity, key) => leaseChainDir(home, identity, key);
  const summary = (identity) => keys(identity).map((key) => ({ key, ...read(dirOf(identity, key)) }));

  function goneAt(dir, epoch) {
    const stored = atomic.readKind("lease", join(dir, goneFileName(epoch)));
    const at = stored.status === "ok" && stored.value?.epoch === epoch ? Date.parse(stored.value.gone_at) : Number.NaN;
    return Number.isNaN(at) ? null : at;
  }

  function markGone(dir, epoch, now) {
    const seen = goneAt(dir, epoch);
    if (seen !== null) return seen;
    assertLeaseWriteAllowed(home, { fsType });
    const file = join(dir, goneFileName(epoch));
    atomic.removeKind("lease", file);
    atomic.createExclusive("lease", file, `${JSON.stringify({ v: ON_DISK_VERSION, epoch, gone_at: new Date(now).toISOString() }, null, 2)}\n`);
    return goneAt(dir, epoch);
  }

  return Object.freeze({ read, append, keys, dirOf, summary, goneAt, markGone });
}

export const STALE_EXIT = 5;
export const staleMessage = (key) => `the lease of ${key} changed while this command ran, so nothing was written: run it again`;
