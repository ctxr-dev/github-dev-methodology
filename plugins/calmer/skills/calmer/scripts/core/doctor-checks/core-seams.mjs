export const SYNC_FOLDERS = Object.freeze([
  { name: "icloud", test: /\/Library\/Mobile Documents\/|\/iCloud ?Drive(?:\/|$)/i },
  { name: "dropbox", test: /\/Dropbox(?:\/|$)/i },
]);
export const REMOTE_FILESYSTEMS = Object.freeze(["nfs", "smbfs", "cifs", "afpfs"]);

export class FilesystemRefused extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "FilesystemRefused";
  }
}

export function classifyFolder(path, { fsType = () => null } = {}) {
  const synced = SYNC_FOLDERS.find((entry) => entry.test.test(path));
  if (synced !== undefined) return { ok: false, kind: synced.name, reason: `${path} is inside ${synced.name}, so a lease file there is not safe` };
  const type = fsType(path);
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

export function doctorChecks(ports) {
  return ports.home === null ? [] : filesystemCheck(ports.home);
}
