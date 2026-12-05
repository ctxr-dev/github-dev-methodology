import { EXIT } from "../output.mjs";
import { lineOf, tupleOf } from "./line.mjs";

export const INTERVAL_MS = 60_000;
export const JITTER = 0.15;
export const MAX_ERRORS = 3;

export const intervalMs = (random) => Math.round(INTERVAL_MS * (1 + (random() * 2 - 1) * JITTER));
const finished = (result) => result.exit !== null && result.exit !== undefined && result.exit !== EXIT.notReady;

export async function watchPull({ changeHost, ref, attention, now = Date.now, sleep, random = Math.random, boundedSeconds = null, maxErrors = MAX_ERRORS, emit = () => {} }) {
  const pollState = { unknownReads: 0 };
  const started = now();
  let previous = null;
  let errors = 0;
  let last = null;
  let lastError = null;
  for (;;) {
    let snapshot = null;
    try {
      snapshot = await changeHost.snapshot(ref);
      errors = 0;
    } catch (error) {
      errors += 1;
      lastError = error;
      if (errors >= maxErrors) return { exit: EXIT.error, error: error.message, last };
    }
    if (snapshot !== null) {
      pollState.unknownReads = snapshot.mergeState === "unknown" ? pollState.unknownReads + 1 : 0;
      const result = await attention(snapshot, { ...pollState });
      last = { snapshot, result };
      if (tupleOf(result) !== previous) {
        previous = tupleOf(result);
        emit(lineOf(snapshot, result, new Date(now()).toISOString()), last);
      }
      if (finished(result)) return { exit: result.exit, last };
    }
    const left = boundedSeconds === null ? Infinity : boundedSeconds * 1000 - (now() - started);
    const delay = intervalMs(random);
    if (left <= delay) {
      if (left > 0) await sleep(left);
      if (last === null) return { exit: EXIT.error, error: lastError.message, last };
      return { exit: EXIT.notReady, last };
    }
    await sleep(delay);
  }
}
