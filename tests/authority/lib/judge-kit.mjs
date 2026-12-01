import { decide } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { contextOf, withPermissions } from "./decide-kit.mjs";
import { NO_HITS } from "./home-kit.mjs";
import { CLIENTS } from "./send-kit.mjs";

export { CLIENTS, withPermissions };

export const AUTHORITIES = Object.freeze(["ask", "scoped", "never"]);

const CLIENT_ASKS = (client) => client.client === "claude" || (client.client === "omp" && client.cap.hasUI === true);
export const EXPECTED = Object.freeze({
  deny: () => "deny",
  ask: (client) => (CLIENT_ASKS(client) ? "ask" : "deny"),
  pass: () => "allow",
});

const leased = () => ({ branch: "feat/x", defaultBranch: "main", leased: true, detached: false });

export const judge = (call, { authority = "scoped", client = CLIENTS[0], ...rest } = {}) =>
  decide(call, contextOf({ client: client.client, cap: client.cap, config: { setUp: true, permissions: withPermissions(authority) }, gitFacts: leased, protectedVerdict: NO_HITS, ...rest }));

export async function mismatches(calls, base, { authorities = AUTHORITIES, ...extra } = {}) {
  const wrong = [];
  for (const authority of authorities) {
    for (const client of CLIENTS) {
      for (const call of calls) {
        const result = await judge(call, { ...extra, authority, client });
        const wanted = EXPECTED[base](client);
        if (result.decision !== wanted) wrong.push(`${authority} ${client.name}: ${JSON.stringify(call)} -> ${result.decision} ${result.rule}, expected ${wanted}`);
      }
    }
  }
  return wrong;
}

export async function holdsFinding(call, rule, decision, extra = {}) {
  const result = await judge(call, extra);
  return result.findings.some((entry) => entry.rule === rule && entry.decision === decision);
}

export const asFiles = (texts) => Object.fromEntries(Object.entries(texts).map(([path, text]) => [path, { kind: "file", text }]));
export const portsOf = (files) => ({ readGitAliases: () => "", readGhAliases: () => "", readScript: (path) => files[path] ?? { kind: "unreadable" } });
