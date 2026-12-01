import { IncompatibleFormat } from "../fs-atomic.mjs";
import { stateFile } from "../paths.mjs";
import { emptyState, readState } from "./state.mjs";

export const STATE_KIND = "drift-state";
export const driftStatePath = (home) => stateFile(home, "drift.json");
export const loadDriftState = (home, options = {}) => readState(driftStatePath(home), options);

export async function saveDriftState({ atomic, home, loaded, state }) {
  if (loaded.status !== "ok" && loaded.status !== "missing") return { saved: false, reason: loaded.status };
  await atomic.writeKind(STATE_KIND, driftStatePath(home), state);
  return { saved: true };
}

export async function repairDriftState({ atomic, home }) {
  const path = driftStatePath(home);
  const before = readState(path);
  if (before.status === "newer") throw new IncompatibleFormat(`${path} was written by a newer calmer, so update calmer`);
  if (before.status !== "corrupt") return { status: before.status, loaded: before };
  const moved = atomic.readKind(STATE_KIND, path);
  if (moved.status === "corrupt") return { status: "moved-aside", movedTo: moved.movedTo, loaded: readState(path) };
  await atomic.writeKind(STATE_KIND, path, emptyState());
  return { status: "replaced", loaded: readState(path) };
}
