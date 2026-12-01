import { join } from "node:path";
import { ASSETS_DIR } from "../core/config/context.mjs";
import { capAuthority } from "../core/drift/cap.mjs";
import { loadRows } from "../core/drift/contracts.mjs";
import { loadDriftState } from "../core/drift/store.mjs";
import { driftMembersOf } from "./hook-providers.mjs";

const hasScoped = (permissions) => Object.values(permissions).includes("scoped");

function brokenIdsOf(loaded) {
  if (loaded.status !== "ok") return [];
  return Object.values(loaded.state.groups).filter((group) => group.status !== "resolved").flatMap((group) => Object.entries(group.rows).filter(([, found]) => found.severity === "broken").map(([id]) => id));
}

async function rowsFor({ loaded, state, ports, env }) {
  const own = ports.driftRows ?? loadRows(join(ports.assetsDir ?? ASSETS_DIR, "contracts"));
  const known = new Set(own.map((row) => row.id));
  if (brokenIdsOf(loaded).every((id) => known.has(id))) return own;
  const { contracts } = await driftMembersOf({ ports, state, env, exec: ports.exec });
  return [...own, ...contracts];
}

export async function cappedState({ state, client, ports, env }) {
  if (!hasScoped(state.permissions)) return state;
  const loaded = loadDriftState(ports.home);
  const rows = await rowsFor({ loaded, state, ports, env });
  const permissions = Object.fromEntries(Object.entries(state.permissions).map(([lock, authority]) => [lock, capAuthority({ authority, loaded, rows, client })]));
  const effective = { ...state.effective, ...Object.fromEntries(Object.entries(permissions).map(([lock, authority]) => [`permissions.${lock}`, authority])) };
  return { ...state, permissions, effective };
}
