import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";

const SCP_FORM = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.+)$/;
const URL_FORM = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?([^/:]+)(?::\d+)?\/(.+)$/i;
const LOCAL_HASH_LENGTH = 16;

function ownerAndRepo(pathText) {
  const parts = pathText.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/, "").split("/");
  if (parts.length !== 2 || parts.some((part) => part === "" || part === "." || part === "..")) return null;
  return { owner: parts[0].toLowerCase(), repo: parts[1].toLowerCase() };
}

export function parseRemote(url) {
  const text = String(url ?? "").trim();
  const found = URL_FORM.exec(text) ?? SCP_FORM.exec(text);
  if (found === null) return null;
  const parts = ownerAndRepo(found[2]);
  return parts === null ? null : { host: found[1].toLowerCase(), ...parts };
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
