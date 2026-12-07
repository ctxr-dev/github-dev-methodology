import { readFileSync } from "node:fs";
import { arch, platform, release } from "node:os";

const VERSION = /(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.]+)?)/;
const PROBE_TIMEOUT_MS = 60_000;

export const parseVersion = (text) => VERSION.exec(String(text ?? ""))?.[1] ?? null;

function toolVersion(exec, tool) {
  try {
    const result = exec.run(tool, ["--version"], { timeout: PROBE_TIMEOUT_MS });
    return result.status === 0 ? parseVersion(result.stdout) : null;
  } catch {
    return null;
  }
}

export function manifestVersion(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8")).version ?? null;
  } catch {
    return null;
  }
}

const clientVersionOf = (client, env) => (typeof client?.version === "function" ? client.version(env) : null);

export function collectFacts({ exec, manifestPath, client = null, env = {}, system = {} }) {
  return {
    calmer: { version: manifestVersion(manifestPath) },
    client: { name: client?.id ?? "unknown", version: clientVersionOf(client, env) },
    os: { platform: system.platform ?? platform(), release: system.release ?? release(), arch: system.arch ?? arch() },
    node: system.node ?? process.versions.node,
    gh: toolVersion(exec, "gh"),
    git: toolVersion(exec, "git"),
  };
}
