import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { git } from "./pushrange.mjs";

const VERSION_LINE = /^version https?:\/\/\S+\/spec\/v1$/;
const OID_LINE = /^oid sha256:([0-9a-f]{64})$/;
const SIZE_LINE = /^size \d+$/;
const POINTER_MAX_BYTES = 1024;
const OBJECT_FILE = "lfs object";

const failure = (status) => ({ status, parts: [] });
const hasOidLine = (part) => part.added.some((item) => OID_LINE.test(item.text));

function oidOfPointer(text) {
  const rows = text.split("\n");
  if (rows.at(-1) === "") rows.pop();
  const oids = rows.map((row) => OID_LINE.exec(row)?.[1]).filter((oid) => oid !== undefined);
  const hasSize = rows.filter((row) => SIZE_LINE.test(row)).length === 1;
  return VERSION_LINE.test(rows[0] ?? "") && oids.length === 1 && hasSize ? oids[0] : null;
}

function pointerOid(ctx, commitId, file) {
  const named = git(ctx.exec, ctx.cwd, ["rev-parse", "--verify", "-q", `${commitId}:${file}`]);
  if (named.status !== 0) return { unreadable: true };
  const blob = named.stdout.trim();
  const size = git(ctx.exec, ctx.cwd, ["cat-file", "-s", blob]);
  if (size.status !== 0) return { unreadable: true };
  if (Number(size.stdout.trim()) > POINTER_MAX_BYTES) return { oid: null };
  const body = git(ctx.exec, ctx.cwd, ["cat-file", "blob", blob]);
  return body.status === 0 ? { oid: oidOfPointer(body.stdout) } : { unreadable: true };
}

function storeOf(ctx) {
  const common = git(ctx.exec, ctx.cwd, ["rev-parse", "--git-common-dir"]);
  if (common.status !== 0 || common.stdout.trim() === "") return null;
  const configured = git(ctx.exec, ctx.cwd, ["config", "--get", "lfs.storage"]);
  const custom = configured.status === 0 ? configured.stdout.trim() : "";
  return resolve(ctx.cwd, common.stdout.trim(), custom === "" ? "lfs" : custom);
}

function objectPart(store, oid, cap, file) {
  const path = join(store, "objects", oid.slice(0, 2), oid.slice(2, 4), oid);
  let stat;
  try {
    stat = statSync(path);
  } catch {
    return failure("unreadable");
  }
  if (!stat.isFile()) return failure("unreadable");
  if (stat.size > cap) return failure("tooLarge");
  try {
    const rows = readFileSync(path, "utf8").split("\n").map((row) => (row.endsWith("\r") ? row.slice(0, -1) : row));
    return { status: "ok", parts: [{ file: `${file} (${OBJECT_FILE})`, combined: false, binary: false, added: rows.map((text, index) => ({ line: index + 1, text })) }] };
  } catch {
    return failure("unreadable");
  }
}

export function lfsObjectParts(ctx, commitId, parts) {
  const found = [];
  for (const part of parts.filter(hasOidLine)) {
    const pointer = pointerOid(ctx, commitId, part.file);
    if (pointer.unreadable) return failure("unreadable");
    if (pointer.oid !== null) found.push({ file: part.file, oid: pointer.oid });
  }
  if (found.length === 0) return { status: "ok", parts: [] };
  const store = storeOf(ctx);
  if (store === null) return failure("unreadable");
  const items = [];
  for (const { file, oid } of found) {
    const read = objectPart(store, oid, ctx.cap, file);
    if (read.status !== "ok") return read;
    items.push(...read.parts);
  }
  return { status: "ok", parts: items };
}
