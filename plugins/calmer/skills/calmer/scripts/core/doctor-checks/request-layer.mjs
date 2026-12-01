import { inspectStore } from "../request/store.mjs";

const REPAIR = "Run calmer cleanup --only state: it shows a preview and then moves the file aside.";

const VERDICTS = Object.freeze({
  missing: () => ({ level: "ok", message: "no rate-limit file yet; it is made on the first write" }),
  empty: () => ({ level: "ok", message: "the rate-limit file is new and empty" }),
  ok: () => ({ level: "ok", message: "the rate-limit file is healthy" }),
  busy: () => ({ level: "ok", message: "another process holds the rate-limit file right now; this is not damage" }),
  damaged: (path, detail) => ({ level: "error", message: `the rate-limit file ${path} is damaged (${detail}). Writes are stopped and reads continue. ${REPAIR}` }),
  unreadable: (path, detail) => ({ level: "error", message: `the rate-limit file ${path} cannot be read (${detail}). Writes are stopped and reads continue. ${REPAIR}` }),
  format: (path, detail) => ({ level: "error", message: `the rate-limit file ${path} was made by another version of calmer (${detail}). Writes are stopped. ${REPAIR}` }),
  runtime: (path, detail) => ({ level: "error", message: detail }),
});

export async function requestLayerCheck(path, options) {
  const found = await inspectStore(path, options);
  return { id: "request-layer", state: found.state, ...VERDICTS[found.state](path, found.detail) };
}
