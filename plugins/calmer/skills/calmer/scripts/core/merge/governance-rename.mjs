import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { listRepoLayers } from "../config/repo-list.mjs";
import { IncompatibleFormat } from "../fs-atomic.mjs";
import { repoId } from "../identity.mjs";
import { repoLayerDir } from "../paths.mjs";
import { fingerprintFileIn, loadRecord } from "./governance-record.mjs";

function ownLayerDir(home, identity) {
  if (identity.host === "local" || typeof identity.owner !== "string" || identity.owner === "") return null;
  try {
    return repoLayerDir(home, identity);
  } catch {
    return null;
  }
}

function storedNodeId(atomic, layer) {
  try {
    const { status, record } = loadRecord({ atomic, path: fingerprintFileIn(dirname(layer.path)) });
    return status === "stored" && typeof record.nodeId === "string" && record.nodeId !== "" ? record.nodeId : null;
  } catch (error) {
    if (error instanceof IncompatibleFormat) return null;
    throw error;
  }
}

export function oldLayersWithNodeId({ home, identity, atomic }) {
  const own = ownLayerDir(home, identity);
  if (own === null || existsSync(join(own, "config.json")) || existsSync(fingerprintFileIn(own))) return [];
  const sameHost = listRepoLayers(home).filter((layer) => layer.id.startsWith(`${identity.host}/`));
  return sameHost.map((layer) => ({ id: layer.id, nodeId: storedNodeId(atomic, layer) })).filter((layer) => layer.nodeId !== null);
}

export function renamesOf({ layers, nodeId, identity }) {
  return layers.filter((layer) => layer.nodeId === nodeId).map((layer) => ({ from: layer.id, to: repoId(identity) }));
}

export async function currentNodeId({ transport, identity }) {
  const endpoint = `repos/${encodeURIComponent(identity.owner)}/${encodeURIComponent(identity.repo)}`;
  try {
    const { body } = await transport.rest("GET", endpoint);
    return typeof body?.node_id === "string" && body.node_id !== "" ? body.node_id : null;
  } catch {
    return null;
  }
}
