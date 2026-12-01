import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { inspectStore } from "../request/store.mjs";

const REPAIR = "Run calmer cleanup --only state: it shows a preview and then moves the file aside.";

const VERDICTS = Object.freeze({
  missing: () => ({ level: "ok", message: "no rate-limit file yet; it is made on the first write" }),
  empty: () => ({ level: "ok", message: "the rate-limit file is new and empty" }),
  ok: () => ({ level: "ok", message: "the rate-limit file is healthy" }),
  busy: () => ({ level: "ok", message: "another process holds the rate-limit file right now; this is not damage" }),
  damaged: (path, detail) => ({ level: "fail", message: `the rate-limit file ${path} is damaged (${detail}). Writes are stopped and reads continue. ${REPAIR}` }),
  unreadable: (path, detail) => ({ level: "fail", message: `the rate-limit file ${path} cannot be read (${detail}). Writes are stopped and reads continue. ${REPAIR}` }),
  format: (path, detail) => ({ level: "fail", message: `the rate-limit file ${path} was made by another version of calmer (${detail}). Writes are stopped. ${REPAIR}` }),
  runtime: (path, detail) => ({ level: "fail", message: detail }),
});

export async function requestLayerCheck(path, options) {
  const found = await inspectStore(path, options);
  return { id: "request-layer", state: found.state, ...VERDICTS[found.state](path, found.detail) };
}

const foldersIn = (folder) => readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);

function storeFiles(home) {
  const base = join(home, "state");
  if (!existsSync(base)) return [];
  return foldersIn(base)
    .flatMap((host) => foldersIn(join(base, host)).map((login) => ({ host, login, path: join(base, host, login, "ratelimit.sqlite") })))
    .filter(({ path }) => existsSync(path));
}

export async function doctorChecks(ports) {
  if (ports.home === null) return [];
  const lines = [];
  for (const { host, login, path } of storeFiles(ports.home)) {
    const { level, message } = await requestLayerCheck(path);
    lines.push({ id: `request-layer.${host}.${login}`, level, message });
  }
  return lines;
}
