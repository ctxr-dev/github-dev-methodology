import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { UPSTREAM_ALIASES, UPSTREAM_TARGET } from "./ports.mjs";

const SCP_FORM = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.+)$/;
const URL_FORM = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?([^/:]+)(?::\d+)?\/(.+)$/i;
const AUTHORITY = /^(?:[^@/\s]*@)?([^@/\s:]+)(?::\d*)?$/;
const GITHUB_HOST = "github.com";
const LOCAL_HASH_LENGTH = 16;
const UPSTREAM_IDS = Object.freeze([UPSTREAM_TARGET, ...UPSTREAM_ALIASES]);

export function canonicalHost(authority) {
  const found = AUTHORITY.exec(String(authority ?? "").trim());
  const host = found === null ? "" : found[1].toLowerCase().replace(/\.+$/, "");
  if (host === "") return null;
  return host === GITHUB_HOST || host.endsWith(`.${GITHUB_HOST}`) ? GITHUB_HOST : host;
}

export function decodedSegments(path) {
  try {
    const trimmed = decodeURIComponent(String(path ?? "")).replace(/^\/+|\/+$/g, "");
    return trimmed === "" ? [] : trimmed.split("/");
  } catch {
    return null;
  }
}

function ownerAndRepo(pathText) {
  const segments = decodedSegments(pathText);
  if (segments === null || segments.length !== 2) return null;
  const parts = [segments[0], segments[1].replace(/\.git$/i, "")];
  if (parts.some((part) => part === "" || part === "." || part === "..")) return null;
  return { owner: parts[0].toLowerCase(), repo: parts[1].toLowerCase() };
}

export function parseRemote(url) {
  const text = String(url ?? "").trim();
  const found = URL_FORM.exec(text) ?? SCP_FORM.exec(text);
  if (found === null) return null;
  const host = canonicalHost(found[1]);
  const parts = ownerAndRepo(found[2]);
  return host === null || parts === null ? null : { host, ...parts };
}

export function isUpstream(identity) {
  if (typeof identity !== "object" || identity === null) return false;
  const host = canonicalHost(identity.host);
  return host !== null && UPSTREAM_IDS.includes(`${host}/${String(identity.owner).toLowerCase()}/${String(identity.repo).toLowerCase()}`);
}

export function localIdentity(root) {
  const hash = createHash("sha256").update(realpathSync.native(root)).digest("hex");
  return { host: "local", owner: null, repo: hash.slice(0, LOCAL_HASH_LENGTH) };
}

export function identityOf({ root, originUrl }) {
  return parseRemote(originUrl) ?? localIdentity(root);
}

export function repoId(identity) {
  if (identity.host === "local") return `local/${identity.repo}`;
  return `${identity.host}/${identity.owner}/${identity.repo}`;
}
