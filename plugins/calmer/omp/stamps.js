import { randomBytes } from "node:crypto";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { stateFile } from "../skills/calmer/scripts/core/paths.mjs";

export const STAMP_NAMES = Object.freeze({ pre: "hook-pre", doctor: "hook-doctor", post: "hook-post", failed: "hook-failed" });

function removeQuietly(path) {
  try {
    rmSync(path, { force: true });
  } catch {
    return;
  }
}

function replaceFile(path, text) {
  const temporary = `${path}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(temporary, text, { mode: 0o600, flag: "wx" });
    renameSync(temporary, path);
    return true;
  } catch {
    removeQuietly(temporary);
    return false;
  }
}

export function createStamps({ client, now = Date.now }) {
  const write = (home, kind) => replaceFile(stateFile(home, `${STAMP_NAMES[kind]}.${client}`), `${Math.floor(now() / 1000)}\n`);
  return Object.freeze({
    pre: (home) => write(home, "pre"),
    doctor: (home) => write(home, "doctor"),
    post: (home) => write(home, "post"),
    failed: (home) => write(home, "failed"),
  });
}
