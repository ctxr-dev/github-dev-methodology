import { denyReason, askReason } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { denyReason as textDeny } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/reason-text.mjs";
import { CLIENTS, OMP_NO_SCREEN, PERMISSIONS, SOLO, STRICT_PER_CLIENT, botPull, leasedFacts, ownPull, judge, withPermissions } from "./matrix-kit.mjs";

export { CLIENTS, OMP_NO_SCREEN, PERMISSIONS, SOLO, STRICT_PER_CLIENT, askReason, botPull, denyReason, judge, leasedFacts, ownPull, textDeny, withPermissions };
export const AT_DECIDE = "decide level per client; the launcher run belongs to launcher-clients-fence";

export const AUTHORITIES = Object.freeze(["ask", "scoped", "never"]);
export const ALL_CLIENTS = Object.freeze([...CLIENTS, OMP_NO_SCREEN]);

const EXPECTED = Object.freeze({
  deny: { claude: "deny", codex: "deny", omp: "deny", "omp without a screen": "deny" },
  ask: { claude: "ask", codex: "deny", omp: "ask", "omp without a screen": "deny" },
  pass: { claude: "allow", codex: "allow", omp: "allow", "omp without a screen": "allow" },
});

export const FIXED_ASK = Object.freeze({ claude: "ask", codex: "deny", omp: "ask" });

export async function mismatches(calls, base, extra = {}) {
  const wrong = [];
  const list = Array.isArray(calls) ? calls : Object.keys(calls);
  for (const call of list) {
    const text = call;
    for (const client of ALL_CLIENTS) {
      const result = await judge(text, { ...extra, client });
      const wanted = EXPECTED[base][client.name];
      if (result.decision !== wanted) wrong.push(`${client.name}: ${JSON.stringify(text)} -> ${result.decision} ${result.rule}, expected ${wanted} (${base})`);
    }
  }
  return wrong;
}

export async function mismatchesPerAuthority(calls, base, extra = {}) {
  const wrong = [];
  for (const value of AUTHORITIES) wrong.push(...(await mismatches(calls, base, { ...extra, permissions: withPermissions(value) })).map((line) => `${value}: ${line}`));
  return wrong;
}

export const ASKING = Object.freeze(CLIENTS.filter((client) => client.name !== "codex"));

export async function reasonMismatches(calls, reasonOf, extra = {}, clients = CLIENTS) {
  const wrong = [];
  for (const call of calls) {
    for (const client of clients) {
      const result = await judge(call, { ...extra, client });
      const wanted = reasonOf(call, client);
      if (result.reason !== wanted) wrong.push(`${client.name}: ${JSON.stringify(call)} -> ${result.rule}: ${result.reason}`);
    }
  }
  return wrong;
}

export async function verdicts(calls, extra = {}) {
  const table = {};
  for (const call of calls) {
    const result = await judge(call, { client: CLIENTS[0], ...extra });
    table[call] = result.decision === "allow" ? "pass" : result.decision;
  }
  return table;
}

export const uniform = (calls, outcome) => Object.fromEntries(calls.map((call) => [call, outcome]));

export async function rulesOf(call, extra = {}) {
  const result = await judge(call, { client: CLIENTS[0], ...extra });
  return result.findings.map((entry) => `${entry.rule}:${entry.decision}`);
}

export async function firedRule(call, rule, extra = {}) {
  const result = await judge(call, { client: CLIENTS[0], ...extra });
  return result.findings.some((entry) => entry.rule === rule);
}

export async function rowMismatches(calls, row, decision, { authorities = AUTHORITIES, extra = SOLO, client = CLIENTS[0] } = {}) {
  const wrong = [];
  for (const value of authorities) {
    for (const call of calls) {
      const result = await judge(call, { ...extra, permissions: withPermissions(value), client });
      if (!result.findings.some((finding) => finding.rule === row && finding.decision === decision)) wrong.push(`${value}: ${JSON.stringify(call)} -> ${result.findings.map((finding) => `${finding.rule}:${finding.decision}`).join(",") || "nothing"}`);
    }
  }
  return wrong;
}

export async function findingReasons(calls, rule, extra = SOLO, clients = ASKING) {
  const found = [];
  for (const call of calls) {
    for (const client of clients) {
      const result = await judge(call, { ...extra, client });
      const finding = result.findings.find((entry) => entry.rule === rule);
      found.push(finding === undefined ? `${client.name}: ${JSON.stringify(call)} -> ${rule} did not fire (${result.rule})` : finding.reason);
    }
  }
  return found;
}
