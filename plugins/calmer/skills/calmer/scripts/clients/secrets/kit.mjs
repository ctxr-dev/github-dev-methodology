import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFsAtomic, loadSinks } from "../../core/fs-atomic.mjs";
import { createMasker } from "../../core/secrets/mask.mjs";
import { readCopy } from "../../core/secrets/status.mjs";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DATA_DIR = join(SKILL, "assets", "data", "secrets");
const SINKS_DIR = join(SKILL, "assets", "sinks");
const DEFAULT_DEADLINE_MS = 40000;
const kits = new WeakMap();

function build(ports) {
  const env = ports.env ?? process.env;
  const now = typeof ports.now === "function" ? ports.now : Date.now;
  const masker = ports.masker ?? createMasker({ dataDir: DATA_DIR, env, requireManifest: false });
  const atomic = createFsAtomic({ sinks: loadSinks(SINKS_DIR), masker });
  return Object.freeze({ home: ports.home, env, exec: ports.exec, now, masker, atomic, texts: readCopy(DATA_DIR), startedAt: ports.startedAt ?? now(), deadlineMs: ports.deadlineMs ?? DEFAULT_DEADLINE_MS });
}

export function kitOf(ports) {
  if (typeof ports?.home !== "string") return null;
  if (!kits.has(ports)) kits.set(ports, build(ports));
  return kits.get(ports);
}
