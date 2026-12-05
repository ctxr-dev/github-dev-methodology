import { createHash } from "node:crypto";
import { repoId } from "../identity.mjs";
import { EXIT } from "../output.mjs";
import { buildPreview, canonicalJson, writePreview } from "../preview.mjs";
import { repoLabel } from "./apply-preview.mjs";
import { layerPath } from "./layers.mjs";

export const MOVE_KIND = "config-move";

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const settingsOf = (layer) => ["active", ...(isObject(layer.set) ? Object.keys(layer.set).sort() : [])];
const digestOf = (layer) => createHash("sha256").update(canonicalJson(layer)).digest("hex");

export const holdsSettings = (layer, preview) => Array.isArray(preview.keys) && settingsOf(layer).join("\n") === preview.keys.join("\n") && digestOf(layer) === preview.layer_digest;

export async function writeMovePreview({ env, from, to, layer }) {
  const [oldName, newName] = [repoId(from), repoId(to)];
  const keys = settingsOf(layer);
  const touches = [{ type: "path", ref: layerPath(env.home, "repo", from) }];
  const preview = await buildPreview({ kind: MOVE_KIND, touches, extra: { from: oldName, to: newName, keys, layer_digest: digestOf(layer) }, repo: repoLabel(env), session: env.session, home: env.home, now: env.now, mask: env.mask });
  await writePreview({ atomic: env.atomic, home: env.home, preview });
  const lines = [
    `move the settings of ${oldName} to ${newName}: ${keys.join(", ")}`,
    `${oldName} keeps none of them. The worktrees and lease records that Calmer keeps for it move too.`,
    `Nothing is moved yet. After the user agrees, run: calmer config move ${oldName} ${newName} --apply ${preview.id}`,
  ];
  return { exit: EXIT.ok, lines: await Promise.all(lines.map(async (line) => String(await env.mask(line)))), data: { preview } };
}
