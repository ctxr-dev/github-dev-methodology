import { EXIT } from "../output.mjs";
import { pollDelayMs } from "../request/poll.mjs";
import { lineOf, tupleOf } from "./line.mjs";
import { askedEveryone, waitsOnPeople } from "./people-wait.mjs";
import { queueExitOf } from "./queue-exit.mjs";
import { placeOf, pullReader } from "./stack.mjs";

export const MAX_ERRORS = 3;

const finished = (result) => result.verdict === "agent" || (result.exit !== null && result.exit !== undefined && result.exit !== EXIT.notReady);

export async function watchPull({ changeHost, ref, attention, reviewers = {}, now = Date.now, sleep, random = Math.random, boundedSeconds = null, maxErrors = MAX_ERRORS, emit = () => {}, emitStack = () => {}, emitStackLost = () => {} }) {
  const pollState = { unknownReads: 0 };
  const readPull = pullReader(changeHost, ref);
  const exitOfQueue = queueExitOf();
  const started = now();
  let previous = null;
  let place = null;
  let errors = 0;
  let last = null;
  let lastError = null;
  for (;;) {
    let snapshot = null;
    let stackLost = null;
    try {
      ({ snapshot, lost: stackLost } = await readPull());
      errors = 0;
    } catch (error) {
      errors += 1;
      lastError = error;
      if (errors >= maxErrors) return { exit: EXIT.error, error: error.message, last };
    }
    if (stackLost !== null) emitStackLost(stackLost);
    if (snapshot !== null) {
      snapshot = exitOfQueue(snapshot);
      pollState.unknownReads = snapshot.mergeState === "unknown" ? pollState.unknownReads + 1 : 0;
      const result = await attention(snapshot, { ...pollState });
      last = { snapshot, result };
      const here = placeOf(snapshot.stack);
      if (here !== null && here !== place) {
        place = here;
        emitStack(snapshot.stack, snapshot);
      }
      if (tupleOf(result) !== previous) {
        previous = tupleOf(result);
        emit(lineOf(snapshot, result, new Date(now()).toISOString()), last);
      }
      if (waitsOnPeople(result)) return askedEveryone(result, { snapshot, reviewers }) ? { exit: EXIT.ok, last, peopleOnly: true } : { exit: EXIT.notReady, last };
      if (finished(result)) return { exit: result.exit, last };
    }
    const left = boundedSeconds === null ? Infinity : boundedSeconds * 1000 - (now() - started);
    const delay = pollDelayMs(random);
    if (left <= delay) {
      if (left > 0) await sleep(left);
      if (last === null) return { exit: EXIT.error, error: lastError.message, last };
      return { exit: EXIT.notReady, last };
    }
    await sleep(delay);
  }
}
