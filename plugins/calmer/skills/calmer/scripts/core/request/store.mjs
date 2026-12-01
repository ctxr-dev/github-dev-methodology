import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { stateFile } from "../paths.mjs";
import { StoreUnavailable } from "./errors.mjs";
import { LIMITS } from "./timing.mjs";

export const STORE_FILE = "ratelimit.sqlite";
export const SCHEMA_VERSION = 1;
export const FLOOR = Object.freeze({ node: [22, 22, 3] });

const BUSY_CODES = new Set([5, 6]);
const DAMAGED_CODES = new Set([11, 26]);
const numbers = (text) => String(text).split(".").map((part) => Number.parseInt(part, 10) || 0);

function atLeast(have, want) {
  for (let at = 0; at < want.length; at += 1) {
    const value = have[at] ?? 0;
    if (value !== want[at]) return value > want[at];
  }
  return true;
}

export function runtimeProblem(versions = process.versions) {
  const floor = `Node ${FLOOR.node.join(".")} or newer with a built-in SQLite`;
  if (!versions.sqlite) return `the rate-limit file needs ${floor}; this Node has no built-in SQLite`;
  if (atLeast(numbers(versions.node), FLOOR.node)) return null;
  return `the rate-limit file needs ${floor}; this is Node ${versions.node}`;
}

export const storePath = (home, { host, login }) => stateFile(home, String(host).toLowerCase(), String(login).toLowerCase(), STORE_FILE);
export const asideTarget = (path, now) => `${path}.damaged-${now}`;

export function classifyStoreError(error) {
  if (error?.code !== "ERR_SQLITE_ERROR" && error?.errcode === undefined) return null;
  const base = Number(error.errcode ?? 1) & 0xff;
  const detail = String(error.errstr ?? error.message);
  if (BUSY_CODES.has(base)) return { reason: "busy", detail };
  if (DAMAGED_CODES.has(base) || /no such table/i.test(detail)) return { reason: "damaged", detail };
  return { reason: "unreadable", detail };
}

const SAYING = Object.freeze({
  busy: (path) => `calmer: the rate-limit file ${path} is held by another process, so no write request is sent. Try again in a moment.`,
  damaged: (path) => `calmer: the rate-limit file ${path} is damaged, so no write request is sent. Run calmer doctor, then calmer cleanup --only state.`,
  unreadable: (path, detail) => `calmer: the rate-limit file ${path} cannot be used (${detail}), so no write request is sent.`,
  format: (path) => `calmer: the rate-limit file ${path} was made by another version of calmer, so no write request is sent. Run calmer cleanup --only state.`,
});

export function toUnavailable(error, path) {
  if (error instanceof StoreUnavailable) return error;
  const found = classifyStoreError(error);
  return found === null ? null : new StoreUnavailable(found.reason, SAYING[found.reason](path, found.detail));
}

export async function withoutExperimentalWarning(work) {
  const original = process.emitWarning;
  process.emitWarning = (warning, ...rest) => {
    const type = typeof rest[0] === "string" ? rest[0] : rest[0]?.type;
    if (type !== "ExperimentalWarning") original.call(process, warning, ...rest);
  };
  try {
    return await work();
  } finally {
    process.emitWarning = original;
  }
}

let sqlite = null;
const loadSqlite = () => (sqlite ??= withoutExperimentalWarning(() => import("node:sqlite")));

function bootstrap(db, path) {
  const version = db.prepare("PRAGMA user_version").get().user_version;
  if (version !== 0 && version !== SCHEMA_VERSION) throw new StoreUnavailable("format", SAYING.format(path));
  if (version === SCHEMA_VERSION) {
    db.prepare("SELECT v FROM pace WHERE k = 'write:tat'").get();
    return;
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS pace(k TEXT PRIMARY KEY, v INTEGER NOT NULL) STRICT, WITHOUT ROWID; PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function wrap(db, path) {
  const read = db.prepare("SELECT v FROM pace WHERE k = :k");
  const write = db.prepare("INSERT INTO pace(k, v) VALUES(:k, :v) ON CONFLICT(k) DO UPDATE SET v = excluded.v");
  const list = db.prepare("SELECT k FROM pace WHERE substr(k, 1, :n) = :p");
  return Object.freeze({
    path,
    get: (key) => read.get({ k: key })?.v ?? 0,
    set: (key, value) => {
      write.run({ k: key, v: value });
    },
    keys: (prefix) => list.all({ n: prefix.length, p: prefix }).map((row) => row.k),
    transaction(work) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = work();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        try {
          db.exec("ROLLBACK");
        } catch {
          throw error;
        }
        throw error;
      }
    },
    close() {
      try {
        db.close();
      } catch {
        return;
      }
    },
  });
}

export async function openStore(path, { ensureDirectory = null, versions = process.versions, busyTimeoutMs = LIMITS.busyTimeoutMs } = {}) {
  const problem = runtimeProblem(versions);
  if (problem !== null) throw new StoreUnavailable("runtime", `calmer: ${problem}, so no write request is sent`);
  const { DatabaseSync } = await loadSqlite();
  if (ensureDirectory !== null) await ensureDirectory(dirname(path));
  let db = null;
  try {
    db = new DatabaseSync(path, { timeout: busyTimeoutMs });
    db.exec(`PRAGMA busy_timeout = ${Math.trunc(busyTimeoutMs)}`);
    bootstrap(db, path);
    return wrap(db, path);
  } catch (error) {
    db?.close();
    const found = toUnavailable(error, path);
    throw found ?? error;
  }
}

export async function inspectStore(path, { versions = process.versions, busyMs = 250 } = {}) {
  if (!existsSync(path)) return { state: "missing", detail: null };
  const problem = runtimeProblem(versions);
  if (problem !== null) return { state: "runtime", detail: problem };
  const { DatabaseSync } = await loadSqlite();
  let db = null;
  try {
    db = new DatabaseSync(path, { readOnly: true, timeout: busyMs });
    const version = db.prepare("PRAGMA user_version").get().user_version;
    const check = db.prepare("PRAGMA quick_check(1)").get().quick_check;
    if (check !== "ok") return { state: "damaged", detail: check };
    if (version === 0) return { state: "empty", detail: null };
    if (version !== SCHEMA_VERSION) return { state: "format", detail: `format ${version}` };
    db.prepare("SELECT v FROM pace WHERE k = 'write:tat'").get();
    return { state: "ok", detail: null };
  } catch (error) {
    const found = classifyStoreError(error);
    if (found === null) throw error;
    return { state: found.reason, detail: found.detail };
  } finally {
    db?.close();
  }
}
