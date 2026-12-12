import { expandAuthority, expandFixed, expandProtected, expandRemoteRefs, loadOracle, sizes } from "../../../tests/authority/expand.mjs";
import { expectedDecision, handCases } from "./matrix-cases.mjs";

export const KEYS = Object.freeze(["commit", "push", "pr", "merge", "auto_merge"]);
export const LAUNCHER_OF = Object.freeze({ claude: "claude", codex: "codex", omp: "omp", "omp-no-screen": "omp" });

const uniform = (value) => Object.freeze(Object.fromEntries(KEYS.map((key) => [key, value])));
const ASK_ALL = uniform("ask");
const SCOPED_ALL = uniform("scoped");
const at = (cwd, pull = null) => Object.freeze({ cwd, pull });
const PLACES = Object.freeze({
  git: { in: at("leased"), out: at("main") },
  push: { in: at("leased"), out: at("leased") },
  "own-pull": { in: at("leased", "own-in"), out: at("leased", "own-out") },
  "bot-pull": { in: at("leased", "bot-in"), out: at("leased", "bot-out") },
});
const SOLO_PLACE = at("leased", "own-in");
const NOWHERE = at("unset");
const permissionOf = (value) => (value === "never" ? "never" : value.startsWith("scoped") ? "scoped" : "ask");

const authorityRow = (entry) => ({ id: entry.id, part: "A", client: entry.client, call: entry.call, world: { ...PLACES[entry.scope][entry.variant], permissions: { ...ASK_ALL, [entry.key]: permissionOf(entry.value) } }, expect: entry.expected });
const fixedRow = (entry) => ({ id: entry.id, part: "B", client: entry.client, call: entry.call, world: { ...SOLO_PLACE, permissions: SCOPED_ALL }, expect: entry.expected });
const unsetRow = (part, id, client, call, expect) => ({ id, part, client, call, world: { ...NOWHERE, permissions: null }, expect });
const handRow = (entry, askOf) => ({ id: `${entry.id} | ${entry.authority} | ${entry.call} | ${entry.client}`, part: entry.part, client: entry.client, call: entry.call, world: { ...SOLO_PLACE, permissions: uniform(entry.authority), repoDir: "repo" }, expect: { decision: expectedDecision(entry.base, askOf(entry.client)) } });

export function generatedMatrix() {
  const oracle = loadOracle();
  const clients = Object.keys(oracle.clients);
  const hand = handCases().flatMap((entry) => clients.map((client) => ({ ...entry, client })));
  const parts = { A: expandAuthority(oracle), B: expandFixed(oracle), D90: expandProtected(oracle), remote: expandRemoteRefs(oracle), D: hand.filter(({ part }) => part === "D"), E: hand.filter(({ part }) => part === "E") };
  const askOf = (client) => oracle.clients[client].ask;
  const rows = [
    ...parts.D.map((entry) => handRow(entry, askOf)),
    ...parts.E.map((entry) => handRow(entry, askOf)),
    ...parts.A.map(authorityRow),
    ...parts.B.map(fixedRow),
    ...clients.flatMap((client) => parts.D90.map((entry) => unsetRow("D90", `${entry.id} | ${client}`, client, entry.call, { decision: entry.expected === "ask" ? askOf(client) : entry.expected }))),
    ...clients.flatMap((client) => parts.remote.positives.map(({ form, call }) => unsetRow("remote", `remote ${form} | ${call} | ${client}`, client, call, { decision: askOf(client), rule: "remote-refs", stricterDenyOk: true }))),
    ...clients.flatMap((client) => parts.remote.nearMisses.map((call) => unsetRow("remote", `remote near miss | ${call} | ${client}`, client, call, { decision: "allow", absent: "remote-refs" }))),
  ];
  const sizeLine = sizes({ "A (actions x values x clients)": parts.A, "B (fixed rows and near misses)": parts.B, "D90 (protected entries)": parts.D90, "remote refs": parts.remote.nearMisses, "D (hardening cases x clients)": parts.D, "E (further hardening cases x clients)": parts.E });
  return { oracle, parts, rows, clients, sizeLine };
}

const groupKey = ({ cwd, pull, permissions, repoDir }) => JSON.stringify([permissions === null ? [] : KEYS.map((key) => permissions[key]), cwd, pull, repoDir ?? "other"]);

export function groupsOf(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = groupKey(row.world);
    if (!groups.has(key)) groups.set(key, { key, world: row.world, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export function chunksOf(rows, limit) {
  const chunks = [];
  let current = [];
  const close = () => {
    if (current.length > 0) chunks.push(current);
    current = [];
  };
  for (const { rows: group } of groupsOf(rows)) {
    for (let from = 0; from < group.length; from += limit) {
      const piece = group.slice(from, from + limit);
      if (current.length + piece.length > limit) close();
      current.push(...piece);
    }
  }
  close();
  return chunks;
}

export function sampleOf(rows) {
  const seen = new Set();
  return rows.filter(({ part, expect }) => {
    const key = [part, expect.decision ?? "none", expect.rule ?? expect.finds ?? expect.absent ?? "-"].join(" | ");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const bodyFilesOf = (rows) => [...new Set(rows.flatMap(({ call }) => [...call.matchAll(/=@([^\s'"]+)/g)].map((found) => found[1])))].filter((name) => name !== "-");
