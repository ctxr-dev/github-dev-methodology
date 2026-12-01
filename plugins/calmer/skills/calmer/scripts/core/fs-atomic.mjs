import { randomBytes } from "node:crypto";
import {
  closeSync, constants, fchmodSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync,
  rmdirSync, unlinkSync, writeSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { FolderError, loadFolder } from "./data.mjs";
import { currentMasker } from "./output.mjs";

export const ON_DISK_VERSION = 2;
const PROOF_FOLDER = Object.freeze(["contrib", "proof"]);
export const MODES = Object.freeze(["document", "machine"]);
export const FIELD_TYPES = Object.freeze(["id", "digest", "enum", "number", "path", "text"]);
const REFUSING_TYPES = new Set(["id", "digest", "enum", "number", "path"]);

export class SinkError extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "SinkError";
  }
}

export class IncompatibleFormat extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "IncompatibleFormat";
    this.exitCode = 6;
  }
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function checkKindEntry(entry, where) {
  if (!isObject(entry)) return [`${where} must be an object`];
  const problems = [];
  if (typeof entry.kind !== "string" || !/^[a-z][a-z0-9-]*$/.test(entry.kind)) problems.push(`${where}.kind must be a lower-case name`);
  if (typeof entry.pattern !== "string" || entry.pattern === "") problems.push(`${where}.pattern must be a path pattern`);
  if (!MODES.includes(entry.mode)) problems.push(`${where}.mode must be document or machine`);
  const fields = entry.fields ?? {};
  if (!isObject(fields) || Object.values(fields).some((type) => !FIELD_TYPES.includes(type))) problems.push(`${where}.fields must map field paths to ${FIELD_TYPES.join(", ")}`);
  const integrity = entry.integrity ?? [];
  if (!Array.isArray(integrity) || integrity.some((name) => typeof name !== "string")) problems.push(`${where}.integrity must list field paths`);
  if (entry.mode === "document" && (entry.fields !== undefined || entry.integrity !== undefined)) problems.push(`${where} is a document and takes no fields or integrity list`);
  return problems;
}

export function checkSinkFile(value) {
  if (!isObject(value)) return ["a sink file must be an object"];
  const problems = [];
  if (value.v !== ON_DISK_VERSION) problems.push(`v must be ${ON_DISK_VERSION}`);
  if (typeof value.slice !== "string" || value.slice === "") problems.push("slice must name the slice");
  if (!Array.isArray(value.kinds) || value.kinds.length === 0) problems.push("kinds must be a non-empty array");
  else value.kinds.forEach((entry, index) => problems.push(...checkKindEntry(entry, `kinds[${index}]`)));
  return problems;
}

export function loadSinks(dir, options = {}) {
  const { entries, digest } = loadFolder(dir, { schema: checkSinkFile, ...options });
  const kinds = new Map();
  const problems = [];
  for (const { file, value } of entries) {
    if (file.replace(/\.json$/, "").split("/").pop() !== value.slice) problems.push(`${file}: the file name must equal its slice "${value.slice}"`);
    for (const entry of value.kinds) {
      if (kinds.has(entry.kind)) problems.push(`${file}: kind "${entry.kind}" is already mapped by ${kinds.get(entry.kind).file}`);
      else kinds.set(entry.kind, { ...entry, file, slice: value.slice });
    }
  }
  if (problems.length > 0) throw new FolderError(problems);
  return { kinds, digest };
}

async function mapLeaves(value, path, visit) {
  if (typeof value === "string") return visit(path, value);
  if (Array.isArray(value)) return Promise.all(value.map((item) => mapLeaves(item, `${path}[]`, visit)));
  if (!isObject(value)) return value;
  const mapped = {};
  for (const [key, item] of Object.entries(value)) mapped[key] = await mapLeaves(item, path === "" ? key : `${path}.${key}`, visit);
  return mapped;
}

function refuseSymlink(path) {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return;
  }
  if (stat.isSymbolicLink()) throw new SinkError(`refuses to write through the symlink ${path}`);
}

function removeQuietly(path) {
  try {
    unlinkSync(path);
  } catch {
    return;
  }
}

const proofRefusal = (path, why) => new SinkError(`refuses to remove ${path}: ${why}`);

function proofTarget(home, path) {
  if (typeof home !== "string" || !isAbsolute(home)) throw new SinkError("a proof tree is removed under an absolute home");
  if (typeof path !== "string" || !isAbsolute(path) || resolve(path) !== path) throw proofRefusal(path, "a proof tree is given by a clean absolute path");
  const inside = relative(join(home, ...PROOF_FOLDER), path);
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) throw proofRefusal(path, "it is not strictly inside the proof folder");
  return inside;
}

export function removeProofTree(home, path) {
  const inside = proofTarget(home, path);
  let found;
  try {
    found = lstatSync(path);
  } catch (error) {
    if (error.code === "ENOENT") return { removed: false };
    throw error;
  }
  if (found.isSymbolicLink()) throw proofRefusal(path, "it is a symlink");
  if (!found.isDirectory()) throw proofRefusal(path, "it is not a folder");
  if (realpathSync(path) !== join(realpathSync(home), ...PROOF_FOLDER, inside)) throw proofRefusal(path, "a symlink is on the way to it");
  rmSync(path, { recursive: true, force: true });
  return { removed: true };
}

function fsyncDir(dir) {
  const dirFd = openSync(dir, "r");
  try {
    fsyncSync(dirFd);
  } finally {
    closeSync(dirFd);
  }
}

function writeTemp(path, data, mode = 0o600) {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = join(dir, `.${basename(path)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
  try {
    const fd = openSync(temp, "wx", 0o600);
    try {
      writeSync(fd, data);
      fchmodSync(fd, mode);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    removeQuietly(temp);
    throw error;
  }
  return temp;
}

function readNoFollow(path) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    if (error.code === "ELOOP") throw new SinkError(`refuses to copy from the symlink ${path}`);
    throw error;
  }
  try {
    return { bytes: readFileSync(fd), mode: fstatSync(fd).mode & 0o777 };
  } finally {
    closeSync(fd);
  }
}

function atomicWrite(path, text) {
  const temp = writeTemp(path, text);
  try {
    renameSync(temp, path);
  } catch (error) {
    removeQuietly(temp);
    throw error;
  }
  fsyncDir(dirname(path));
}

function exclusiveCreate(path, bytes, mode) {
  const temp = writeTemp(path, bytes, mode);
  try {
    linkSync(temp, path);
  } catch (error) {
    if (error.code === "EEXIST") return { created: false };
    throw error;
  } finally {
    removeQuietly(temp);
  }
  fsyncDir(dirname(path));
  return { created: true };
}

export function createFsAtomic({ sinks, masker, clock = Date.now }) {
  const active = () => masker ?? currentMasker();
  const resolveKind = (kind) => {
    const sink = sinks.kinds.get(kind);
    if (sink === undefined) throw new SinkError(`no sink file maps the file kind "${kind}"`);
    return sink;
  };

  async function prepareMachine(sink, value) {
    if (!isObject(value) || value.v !== ON_DISK_VERSION) throw new SinkError(`a ${sink.kind} file must be an object with "v": ${ON_DISK_VERSION}`);
    const integrity = new Set(sink.integrity ?? []);
    const visit = async (path, text) => {
      if (integrity.has(path)) return text;
      if (REFUSING_TYPES.has(sink.fields?.[path])) {
        const { hits } = await active().scan(text, { profile: "block" });
        if (hits.length > 0) throw new SinkError(`the field "${path}" holds a token-shaped value, so the write is refused and the old file is intact`);
        return text;
      }
      return String(await active().mask(text));
    };
    return mapLeaves(value, "", visit);
  }

  async function writeKind(kind, path, content) {
    const sink = resolveKind(kind);
    refuseSymlink(path);
    const text = sink.mode === "document" ? String(await active().mask(String(content))) : `${JSON.stringify(await prepareMachine(sink, content), null, 2)}\n`;
    atomicWrite(path, text);
    return { path, bytes: Buffer.byteLength(text) };
  }

  function readKind(kind, path) {
    const sink = resolveKind(kind);
    let text;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      return { status: "missing" };
    }
    if (sink.mode === "document") return { status: "ok", text };
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      const movedTo = `${path}.corrupt-${clock()}`;
      renameSync(path, movedTo);
      return { status: "corrupt", movedTo };
    }
    if (isObject(value) && Number.isInteger(value.v) && value.v > ON_DISK_VERSION) {
      throw new IncompatibleFormat(`${path} was written with on-disk v${value.v}; this calmer reads v${ON_DISK_VERSION}, so update calmer`);
    }
    return { status: "ok", value };
  }

  async function displayKind(kind, text) {
    const sink = resolveKind(kind);
    if (sink.mode !== "document") throw new SinkError(`the file kind "${kind}" is not a document`);
    return String(await active().mask(text));
  }

  function removeKind(kind, path) {
    resolveKind(kind);
    refuseSymlink(path);
    removeQuietly(path);
  }

  function createExclusive(kind, path, bytes) {
    resolveKind(kind);
    refuseSymlink(path);
    return exclusiveCreate(path, bytes);
  }

  function copyFileKind(kind, sourcePath, destPath) {
    resolveKind(kind);
    refuseSymlink(destPath);
    const { bytes, mode } = readNoFollow(sourcePath);
    return { status: exclusiveCreate(destPath, bytes, mode).created ? "copied" : "exists" };
  }

  function removeEmptyDirKind(kind, path) {
    resolveKind(kind);
    refuseSymlink(path);
    try {
      rmdirSync(path);
    } catch (error) {
      if (["ENOENT", "ENOTEMPTY", "EEXIST"].includes(error.code)) return { removed: false };
      throw error;
    }
    return { removed: true };
  }

  return Object.freeze({ writeKind, readKind, displayKind, removeKind, removeEmptyDirKind, createExclusive, copyFileKind });
}
