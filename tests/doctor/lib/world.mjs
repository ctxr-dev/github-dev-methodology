import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { adapter as claude } from "../../../plugins/calmer/skills/calmer/scripts/clients/claude/adapter.mjs";
import { adapter as codex } from "../../../plugins/calmer/skills/calmer/scripts/clients/codex/adapter.mjs";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { adapter as omp } from "../../../plugins/calmer/skills/calmer/scripts/clients/omp/adapter.mjs";
import { seededMasker } from "../../seams/lib/masker.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { SCRIPTS_DIR, scriptFile } from "./paths.mjs";

const ATOMIC = createFsAtomic({ sinks: loadSinks(join(SCRIPTS_DIR, "..", "assets", "sinks")), masker: seededMasker() });
export const NOW = Date.parse("2026-12-01T12:00:00Z");
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const ADAPTERS = Object.freeze({ claude, codex, omp });
export { claude, codex, omp };

export function doctorWorld(t, options = {}) {
  const { names = ["claude", "codex", "omp"], ancestor = null, env = {}, shell = { ok: true, message: "" }, scriptPath = scriptFile("calmer.mjs"), configured = true } = options;
  const account = tmpDir(t, "doctor-account-");
  const home = join(account, ".calmer");
  mkdirSync(join(home, "state"), { recursive: true });
  const stamp = (kind, client, msAgo) => writeFileSync(join(home, "state", `${kind}.${client}`), `${Math.floor((NOW - msAgo) / 1000)}\n`);
  const lock = () => chmodSync(join(home, "state"), 0o555);
  const ports = {
    home: configured ? home : null, account, env, cwd: account, now: NOW, isTerminal: false, scriptPath, ancestor, client: null,
    exec: { shellSyntax: () => shell }, read: readFileSync, assetsDir: join(SCRIPTS_DIR, "..", "assets"), atomic: ATOMIC, pluginRoot: join(SCRIPTS_DIR, "..", "..", ".."),
    clients: new Map(names.map((name) => [name, ADAPTERS[name]])), ...(options.ports ?? {}),
  };
  return { ports, home, account, stamp, lock };
}

export const ids = (lines) => lines.map((line) => line.id);
export const levels = (lines) => lines.map((line) => line.level);
