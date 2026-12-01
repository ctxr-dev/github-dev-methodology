import { stateFile } from "../paths.mjs";
import { runningClient } from "./canary.mjs";
import { fail, ok, warn } from "./lines.mjs";

const fileOf = (home, kind, client) => stateFile(home, `${kind}.${client}`);

function ignoredLines(ports) {
  return [...ports.clients.values()].flatMap((adapter) => {
    const found = ports.atomic.readKind("deny-ignored", fileOf(ports.home, "deny-ignored", adapter.id));
    if (found.status !== "ok") return [];
    return [fail(`deny-proof.${adapter.id}`, `the client ran the denied probe: hooks are not obeyed on ${adapter.id} ${found.value?.version ?? "unknown"}`)];
  });
}

function runningLine(ports) {
  const running = runningClient(ports);
  if (running === null) return [ok("deny-proof", "Deny proof: not checked from a plain terminal")];
  const version = running.version(ports.env) ?? "unknown";
  const proof = ports.atomic.readKind("deny-proved", fileOf(ports.home, "deny-proved", running.id));
  if (proof.status === "ok" && proof.value?.version === version) return [ok(`deny-proof.${running.id}`, `the denied probe ran on ${running.id} ${version}`)];
  return [warn(`deny-proof.${running.id}`, `no proof that ${running.id} ${version} obeys a deny: ask the agent to run \`calmer probe\` once; it must be denied`)];
}

export function denyProofLines(ports) {
  if (ports.home === null) return [];
  const ignored = ignoredLines(ports);
  return ignored.length > 0 ? ignored : runningLine(ports);
}
