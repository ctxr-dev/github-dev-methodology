import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { assertLeaseWriteAllowed } from "../doctor-checks/core-seams.mjs";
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

  return Object.freeze({ read, append, keys, dirOf, summary });
}

export const STALE_EXIT = 5;
export const staleMessage = (key) => `the lease of ${key} changed while this command ran, so nothing was written: run it again`;
