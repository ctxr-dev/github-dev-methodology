import { statfsSync } from "node:fs";
import { dirname } from "node:path";

export const SYNC_FOLDERS = Object.freeze([
  { name: "icloud", test: /\/Library\/Mobile Documents\/|\/iCloud ?Drive(?:\/|$)/i },
  { name: "dropbox", test: /\/Dropbox(?:\/|$)/i },
]);
export const REMOTE_FILESYSTEMS = Object.freeze(["nfs", "smbfs", "cifs", "afpfs"]);

const REMOTE_TYPE_NUMBERS = Object.freeze({
  linux: new Map([[0x6969, "nfs"], [0x517b, "smbfs"], [0xff534d42, "cifs"], [0xfe534d42, "cifs"]]),
  darwin: new Map([[2, "nfs"]]),
});

function typeNumberAt(statfs, folder) {
  try {
    return statfs(folder).type;
  } catch {
    return null;
  }
}

export function probeFilesystem(path, { statfs = statfsSync, platform = process.platform } = {}) {
  const numbers = REMOTE_TYPE_NUMBERS[platform];
  let folder = path;
  while (numbers !== undefined) {
    const number = typeNumberAt(statfs, folder);
    if (number !== null) return numbers.get(number) ?? null;
    const parent = dirname(folder);
    if (parent === folder) break;
    folder = parent;
  }
  return null;
}

export class FilesystemRefused extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "FilesystemRefused";
  }
}

export function classifyFolder(path, { fsType, statfs, platform } = {}) {
  const synced = SYNC_FOLDERS.find((entry) => entry.test.test(path));
  if (synced !== undefined) return { ok: false, kind: synced.name, reason: `${path} is inside ${synced.name}, so a lease file there is not safe` };
  const type = (fsType ?? ((folder) => probeFilesystem(folder, { statfs, platform })))(path);
  if (type !== null && REMOTE_FILESYSTEMS.includes(String(type).toLowerCase())) return { ok: false, kind: String(type).toLowerCase(), reason: `${path} is on ${type}, so a lease file there is not safe` };
  return { ok: true, kind: "local", reason: null };
}

export function filesystemCheck(home, options) {
  const verdict = classifyFolder(home, options);
  return { id: "filesystem", level: verdict.ok ? "ok" : "warn", message: verdict.ok ? `${home} is on a local disk` : verdict.reason };
}

export function assertLeaseWriteAllowed(home, options) {
  const verdict = classifyFolder(home, options);
  if (!verdict.ok) throw new FilesystemRefused(`a lease write is refused: ${verdict.reason}`);
}

export const BINDING_OFF_MESSAGE = "this shell gives no client session id, so a preview is bound to the repository, the home and the expiry only";

export const bindingCheck = (session) => (session === null ? [{ id: "preview-binding", level: "warn", message: BINDING_OFF_MESSAGE }] : []);

export function doctorChecks(ports) {
  const filesystem = ports.home === null ? [] : [filesystemCheck(ports.home, { fsType: ports.fsType })];
  return [...filesystem, ...bindingCheck(ports.session)];
}
