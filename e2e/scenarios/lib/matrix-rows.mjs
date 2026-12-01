import { expandAuthority, expandFixed, expandProtected, expandRemoteRefs, loadOracle, sizes } from "../../../tests/authority/expand.mjs";

export const KEYS = Object.freeze(["commit", "push", "pr", "merge", "auto_merge"]);
export const ASK_ALL = Object.freeze(Object.fromEntries(KEYS.map((key) => [key, "ask"])));
export const SCOPED_ALL = Object.freeze(Object.fromEntries(KEYS.map((key) => [key, "scoped"])));
export const LAUNCHER_OF = Object.freeze({ claude: "claude", codex: "codex", omp: "omp", "omp-no-screen": "omp" });

const LEASED = Object.freeze({ cwd: "leased", pull: null });
const PLACES = Object.freeze({
  git: { in: LEASED, out: { cwd: "main", pull: null } },
  push: { in: LEASED, out: LEASED },
  "own-pull": { in: { cwd: "leased", pull: "own-in" }, out: { cwd: "leased", pull: "own-out" } },
  "bot-pull": { in: { cwd: "leased", pull: "bot-in" }, out: { cwd: "leased", pull: "bot-out" } },
});
const SOLO_PLACE = Object.freeze({ cwd: "leased", pull: "own-in" });
const NOWHERE = Object.freeze({ cwd: "unset", pull: null });
const PLACEHOLDER_ID = "0123456789abcdef";

const permissionOf = (value) => (value === "never" ? "never" : value.startsWith("scoped") ? "scoped" : "ask");
const withIds = (call) => call.replace(/\{id(?::[a-z-]+)?\}/g, PLACEHOLDER_ID);

const authorityRow = (entry) => ({
  id: entry.id,
  part: "A",
  client: entry.client,
  call: withIds(entry.call),
  world: { ...PLACES[entry.scope][entry.variant], permissions: { ...ASK_ALL, [entry.key]: permissionOf(entry.value) } },
  expect: entry.expected,
});

const fixedRow = (entry) => ({ id: entry.id, part: "B", client: entry.client, call: withIds(entry.call), world: { ...SOLO_PLACE, permissions: SCOPED_ALL }, expect: entry.expected });

export function generatedMatrix() {
  const oracle = loadOracle();
  const parts = { A: expandAuthority(oracle), B: expandFixed(oracle), D90: expandProtected(oracle), remote: expandRemoteRefs(oracle) };
  const clients = Object.keys(oracle.clients);
  const askOf = (client) => oracle.clients[client].ask;
  const rows = [
    ...parts.A.map(authorityRow),
    ...parts.B.map(fixedRow),
    ...clients.flatMap((client) => parts.D90.map((entry) => ({ id: `${entry.id} | ${client}`, part: "D90", client, call: entry.call, world: { ...NOWHERE, permissions: null }, expect: { decision: entry.expected === "ask" ? askOf(client) : entry.expected } }))),
    ...clients.flatMap((client) => parts.remote.positives.map(({ form, call }) => ({ id: `remote ${form} | ${call} | ${client}`, part: "remote", client, call, world: { ...NOWHERE, permissions: null }, expect: { decision: askOf(client), rule: "remote-refs", stricterDenyOk: true } }))),
    ...clients.flatMap((client) => parts.remote.nearMisses.map((call) => ({ id: `remote near miss | ${call} | ${client}`, part: "remote", client, call, world: { ...NOWHERE, permissions: null }, expect: { absent: "remote-refs" } }))),
  ];
  const sizeLine = sizes({ "A (actions x values x clients)": parts.A, "B (fixed rows and near misses)": parts.B, "D90 (protected entries)": parts.D90, "remote refs": parts.remote.nearMisses });
  return { oracle, parts, rows, clients, sizeLine };
}

export function groupKey(row) {
  const { cwd, pull, permissions } = row.world;
  return JSON.stringify([cwd, pull, permissions === null ? null : KEYS.map((key) => permissions[key])]);
}

export function groupsOf(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = groupKey(row);
    if (!groups.has(key)) groups.set(key, { world: row.world, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].sort((a, b) => groupKey({ world: a.world }).localeCompare(groupKey({ world: b.world })));
}
