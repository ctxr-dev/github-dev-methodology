import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { listRepoLayers } from "../config/repo-list.mjs";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { repoId } from "../identity.mjs";
import { RECORD_KIND, fingerprintFileIn } from "../merge/governance-record.mjs";
import { storeFailedText } from "../merge/governance-text.mjs";
import { repoLayerDir } from "../paths.mjs";
import { createGit } from "./git.mjs";
import { rootCommitOf } from "./repository.mjs";

const RECORDED = "folder-recorded";
const MOVED = "folder-moved";

const recordedText = () => "Calmer stored the first commit of this repository, so that it can find these settings again if the folder moves.";
const movedText = ({ from, to }) => `This folder has no Calmer settings, but ${from} holds the settings of a repository with the same first commit, so the folder may have moved. Run: calmer config move ${from} ${to} to see a preview. Nothing moves until the user agrees and you run it again with --apply <preview-id>.`;

function currentRoot({ exec, cwd }) {
  try {
    exec.binary("git");
  } catch (error) {
    if (error?.name === "ExecRefused") return null;
    throw error;
  }
  return rootCommitOf(createGit({ exec }), cwd);
}

function storedRoot(layer) {
  try {
    const record = JSON.parse(readFileSync(fingerprintFileIn(dirname(layer.path)), "utf8"));
    const usable = record?.v === ON_DISK_VERSION && typeof record.rootCommit === "string" && record.rootCommit !== "";
    return usable ? record.rootCommit : null;
  } catch {
    return null;
  }
}

function recordRoot({ atomic, layerFolder, rootCommit }) {
  try {
    const bytes = `${JSON.stringify({ v: ON_DISK_VERSION, rootCommit }, null, 2)}\n`;
    const { created } = atomic.createExclusive(RECORD_KIND, fingerprintFileIn(layerFolder), bytes);
    return created ? [{ id: RECORDED, level: "ok", message: recordedText() }] : [];
  } catch (error) {
    return [{ id: RECORDED, level: "fail", message: storeFailedText(error) }];
  }
}

function offersFor({ home, identity, rootCommit }) {
  const to = repoId(identity);
  return listRepoLayers(home)
    .filter((layer) => layer.id.startsWith("local/") && storedRoot(layer) === rootCommit)
    .map(({ id }) => ({ id: MOVED, level: "warn", message: movedText({ from: id, to }) }));
}

export function movedFolderChecks(ports) {
  const { home, identity, atomic } = ports;
  if (home === null || identity?.host !== "local" || atomic === undefined) return [];
  const layerFolder = repoLayerDir(home, identity);
  const hasLayer = existsSync(join(layerFolder, "config.json"));
  if (hasLayer && existsSync(fingerprintFileIn(layerFolder))) return [];
  const rootCommit = currentRoot(ports);
  if (rootCommit === null) return [];
  return hasLayer ? recordRoot({ atomic, layerFolder, rootCommit }) : offersFor({ home, identity, rootCommit });
}
