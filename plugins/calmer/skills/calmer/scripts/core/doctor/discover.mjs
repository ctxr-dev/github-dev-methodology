import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fail, normalizeLines } from "./lines.mjs";

export const CHECKS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../doctor-checks");

export function discoverNames(dir = CHECKS_DIR) {
  return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".mjs")).map((entry) => entry.name.slice(0, -".mjs".length)).sort();
}

function needsOf(loaded, name) {
  const needs = loaded.doctorNeeds ?? [];
  if (!Array.isArray(needs) || !needs.every((word) => typeof word === "string" && word !== "")) throw new Error(`doctorNeeds of ${name} must be a list of names`);
  return needs;
}

function unmetReason(needs, ports) {
  if (needs.length === 0) return null;
  if (typeof ports.requires !== "function") return `needs ${needs.join(", ")}, and this context cannot tell if they are there`;
  const found = ports.requires(needs);
  return found.active ? null : (found.reason ?? `needs ${needs.join(", ")}`);
}

async function loadCheck(dir, name) {
  const loaded = await import(pathToFileURL(join(dir, `${name}.mjs`)).href);
  if (typeof loaded.doctorChecks !== "function") throw new Error("it exports no doctorChecks");
  return { run: loaded.doctorChecks, needs: needsOf(loaded, name) };
}

const NO_ACCOUNT_REASON = "the account database has no entry for this account, so Calmer cannot find its home folder";

export async function runChecks({ dir = CHECKS_DIR, ports }) {
  const lines = [];
  const skipped = [];
  for (const name of discoverNames(dir)) {
    try {
      const check = await loadCheck(dir, name);
      const reason = unmetReason(check.needs, ports);
      if (reason !== null) skipped.push({ name, reason });
      else lines.push(...normalizeLines(await check.run(ports), name));
    } catch (error) {
      if (ports.account === null) skipped.push({ name, reason: NO_ACCOUNT_REASON });
      else lines.push(fail(name, `the check ${name} could not run: ${error.message}`));
    }
  }
  return { lines, skipped };
}
