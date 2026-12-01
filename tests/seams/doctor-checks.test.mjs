import assert from "node:assert/strict";
import { test } from "node:test";
import { FilesystemRefused, assertLeaseWriteAllowed, classifyFolder, filesystemCheck } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/core-seams.mjs";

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
