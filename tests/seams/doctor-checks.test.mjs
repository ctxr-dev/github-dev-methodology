import assert from "node:assert/strict";
import { test } from "node:test";
import { FilesystemRefused, REMOTE_FILESYSTEMS, assertLeaseWriteAllowed, classifyFolder, doctorChecks, filesystemCheck, probeFilesystem } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/core-seams.mjs";
import { createChains } from "../../plugins/calmer/skills/calmer/scripts/core/leases/chain.mjs";

test("a home inside iCloud or Dropbox is refused and a plain home is fine", () => {
  assert.equal(classifyFolder("/Users/a/Library/Mobile Documents/com~apple~CloudDocs/calmer").kind, "icloud");
  assert.equal(classifyFolder("/Users/a/Dropbox/calmer").kind, "dropbox");
  assert.equal(classifyFolder("/Users/a/iCloud Drive/x").kind, "icloud");
  assert.deepEqual(classifyFolder("/Users/a/.calmer"), { ok: true, kind: "local", reason: null });
});

test("nfs, smbfs, cifs and afpfs mounts are refused by the filesystem type", () => {
  for (const type of ["nfs", "SMBFS", "cifs", "afpfs"]) assert.equal(classifyFolder("/mnt/x", { fsType: () => type }).ok, false, type);
  assert.equal(classifyFolder("/mnt/x", { fsType: () => "apfs" }).ok, true);
});

test("a lease write on a cloud folder is refused and doctor warns", () => {
  const home = "/Users/a/Dropbox/.calmer";
  assert.throws(() => assertLeaseWriteAllowed(home), (error) => error instanceof FilesystemRefused && /a lease write is refused/.test(error.message));
  assert.equal(filesystemCheck(home).level, "warn");
  assert.deepEqual(filesystemCheck("/Users/a/.calmer"), { id: "filesystem", level: "ok", message: "/Users/a/.calmer is on a local disk" });
  assert.doesNotThrow(() => assertLeaseWriteAllowed("/Users/a/.calmer"));
});

test("doctorChecks gives the same filesystem line as the bridge did, and nothing without a home", () => {
  assert.deepEqual(doctorChecks({ home: null }), []);
  assert.deepEqual(doctorChecks({ home: "/Users/a/.calmer" }), [{ id: "filesystem", level: "ok", message: "/Users/a/.calmer is on a local disk" }]);
  const [line] = doctorChecks({ home: "/Users/a/Dropbox/.calmer" });
  assert.deepEqual([line.id, line.level], ["filesystem", "warn"]);
  assert.match(line.message, /is inside dropbox/);
});

const BINDING_OFF = { id: "preview-binding", level: "warn", message: "this shell gives no client session id, so a preview is bound to the repository, the home and the expiry only" };
const bindingLines = (session) => doctorChecks({ home: "/Users/a/.calmer", session }).filter((entry) => entry.id === "preview-binding");

test("doctor reports the preview binding as off where the client gives no session id", () => {
  assert.deepEqual(bindingLines(null), [BINDING_OFF]);
  assert.deepEqual(doctorChecks({ home: null, session: null }), [BINDING_OFF]);
});

test("doctor says nothing about the preview binding when a session id is there, or when the session is not known", () => {
  assert.deepEqual(bindingLines({ client: "claude", id: "s1", agentKind: "main", parentId: null }), []);
  assert.deepEqual(bindingLines(undefined), []);
});

const answers = (type) => () => ({ type });
const LINUX_NFS = Object.freeze({ statfs: answers(0x6969), platform: "linux" });

test("the probe names a remote file system by the type number that statfs reports, on Linux and on macOS", () => {
  const onLinux = (type) => probeFilesystem("/mnt/x", { statfs: answers(type), platform: "linux" });
  assert.deepEqual([0x6969, 0x517b, 0xff534d42, 0xfe534d42, 0xef53].map(onLinux), ["nfs", "smbfs", "cifs", "cifs", null]);
  assert.equal(probeFilesystem("/mnt/x", { statfs: answers(2), platform: "darwin" }), "nfs");
  assert.equal(probeFilesystem("/mnt/x", { statfs: answers(26), platform: "darwin" }), null);
  assert.equal(probeFilesystem("/mnt/x", { statfs: answers(0x6969), platform: "win32" }), null);
});

test("the probe asks the nearest folder that exists and treats a folder that cannot be read as not remote", () => {
  const asked = [];
  const statfs = (folder) => {
    asked.push(folder);
    if (folder !== "/mnt/x") throw Object.assign(new Error("no such folder"), { code: "ENOENT" });
    return { type: 0x6969 };
  };
  assert.equal(probeFilesystem("/mnt/x/.calmer/state", { statfs, platform: "linux" }), "nfs");
  assert.deepEqual(asked, ["/mnt/x/.calmer/state", "/mnt/x/.calmer", "/mnt/x"]);
  const nothing = () => {
    throw new Error("no such folder");
  };
  assert.equal(probeFilesystem("/mnt/x/.calmer", { statfs: nothing, platform: "linux" }), null);
});

test("the probe runs on the real disk of this checkout without throwing", () => {
  assert.ok([null, ...REMOTE_FILESYSTEMS].includes(probeFilesystem(import.meta.dirname)));
});

test("with no probe given, a home on an nfs mount is refused, doctor warns and a lease write is refused", async () => {
  const home = "/mnt/x/.calmer";
  assert.deepEqual(classifyFolder(home, LINUX_NFS), { ok: false, kind: "nfs", reason: `${home} is on nfs, so a lease file there is not safe` });
  assert.equal(filesystemCheck(home, LINUX_NFS).level, "warn");
  assert.throws(() => assertLeaseWriteAllowed(home, LINUX_NFS), (error) => error instanceof FilesystemRefused && /on nfs/.test(error.message));
  const chains = createChains({ atomic: null, home, fsType: () => "nfs", masker: null });
  await assert.rejects(() => chains.append(`${home}/chain`, { head: null, record: { epoch: 1 } }), (error) => error instanceof FilesystemRefused);
});

test("doctor passes the probe of its ports on to the filesystem line", () => {
  const [line] = doctorChecks({ home: "/mnt/x/.calmer", fsType: () => "smbfs" });
  assert.deepEqual([line.id, line.level, line.message], ["filesystem", "warn", "/mnt/x/.calmer is on smbfs, so a lease file there is not safe"]);
});
