import { closeSync, mkdirSync, openSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { GateError } from "./errors.mjs";

export const LOCK_WAIT_MS = 10_000;
const POLL_MS = 20;

const pause = (milliseconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);

function tryCreate(lock) {
  try {
    closeSync(openSync(lock, "wx"));
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
}

const refusal = (lock, waitMs) => new GateError(`another command is writing the record: ${lock} still exists after ${waitMs} ms; if no gate command is running, a killed one left it, so delete that file and run this again`);

export function withRecordLock(lock, action, waitMs = LOCK_WAIT_MS) {
  mkdirSync(dirname(lock), { recursive: true });
  const deadline = Date.now() + waitMs;
  while (!tryCreate(lock)) {
    if (Date.now() >= deadline) throw refusal(lock, waitMs);
    pause(POLL_MS);
  }
  try {
    return action();
  } finally {
    rmSync(lock, { force: true });
  }
}
