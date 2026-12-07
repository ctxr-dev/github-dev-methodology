const FULL_SHA = /^[0-9a-f]{40}$/;

export const FILE_TEXT = "A run-tagged file for the Calmer live end-to-end run.\nIt reaches a run-tagged branch only.\n";
export const POLL_ATTEMPTS = 30;
export const POLL_GAP_MS = 2000;

export const base64 = (text) => Buffer.from(text).toString("base64");
export const isSha = (value) => FULL_SHA.test(String(value));
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function untilFound(read, found, wait = pause) {
  let latest = await read();
  for (let attempt = 1; attempt < POLL_ATTEMPTS && !found(latest); attempt += 1) {
    await wait(POLL_GAP_MS);
    latest = await read();
  }
  return latest;
}
