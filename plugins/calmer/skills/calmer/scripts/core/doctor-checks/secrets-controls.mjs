import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readSwitches } from "../switch.mjs";
import { liveEntries, loadKey } from "../secrets/allow.mjs";
import { ageInDays, fill, readCopy, readManifest } from "../secrets/status.mjs";
import { STATED_LIMITS, countUnknownShapes } from "../secrets/toolresult.mjs";

const DAY_MS = 86_400_000;
const LOUD_DAYS = 120;
const WARN_DAYS = 60;

function listLine(manifest, now, texts) {
  const ageDays = ageInDays(manifest, now);
  if (ageDays === null) return { text: "pattern list: no manifest was found", level: "warn" };
  const base = `pattern list: made ${String(manifest.generatedAt).slice(0, 10)}, ${ageDays} days old`;
  if (ageDays >= LOUD_DAYS) return { text: `${base}. ${fill(texts.staleData, { days: ageDays })}`, level: "loud" };
  return { text: base, level: ageDays >= WARN_DAYS ? "warn" : "ok" };
}

export function secretsCheck({ home, atomic, dataDir, now = Date.now(), read = readFileSync }) {
  const texts = readCopy(dataDir, read);
  const manifest = readManifest(dataDir, read);
  const found = listLine(manifest, now, texts);
  const lines = [found.text];
  const guard = readSwitches({ home, now, read }).secrets;
  lines.push(guard.active ? `switch: the secret checks are off until ${guard.until}` : "switch: the secret checks are on");
  const entries = liveEntries({ home, atomic, now });
  const keyMissing = loadKey(home, read) === null;
  if (keyMissing) lines.push("secrets.key does not exist yet, so every allowed entry is inert; it is made with the first block record");
  for (const entry of entries) {
    const left = Math.max(0, Math.ceil((Date.parse(entry.expiresAt) - now) / DAY_MS));
    lines.push(`allowed ${entry.id}: rule ${entry.rule}, repo ${entry.repo}, file ${entry.file}, ${left} days left`);
  }
  const unknown = countUnknownShapes({ atomic, home });
  if (unknown.length > 0) lines.push(fill(texts.unknownShapes, { counts: unknown.map(({ client, count }) => `${count} on ${client}`).join(", ") }));
  lines.push(STATED_LIMITS.codex);
  lines.push(STATED_LIMITS.failedCalls);
  const level = found.level === "ok" && !(keyMissing && entries.length > 0) && !guard.active ? "ok" : "warn";
  return { id: "secrets", level, loud: found.level === "loud", message: lines.join("\n"), lines };
}

export function doctorChecks(ports) {
  if (ports.home === null) return [];
  const found = secretsCheck({ home: ports.home, atomic: ports.atomic, dataDir: join(ports.assetsDir, "data", "secrets"), now: ports.now, read: ports.read });
  return { id: found.id, level: found.level, message: found.lines.join("; "), details: found.lines };
}
