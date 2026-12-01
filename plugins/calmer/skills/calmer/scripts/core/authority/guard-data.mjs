import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkHookData, checkProtectedPaths, checkReaders, checkRemoteRefs, checkSendForms } from "./guard-checks.mjs";

export const GUARD_DATA_FILES = Object.freeze({
  remoteRefs: "remote-refs.json",
  hookEnvAllow: "hook-env-allow.json",
  hookSwitches: "hook-switches.json",
  mcpWriteTools: "mcp-write-tools.json",
  protectedPaths: "protected-paths.json",
  readers: "readers.json",
  sendForms: "send-forms.json",
});

export function loadGuardData(dir, read = readFileSync) {
  const data = {};
  for (const [key, file] of Object.entries(GUARD_DATA_FILES)) {
    try {
      data[key] = JSON.parse(read(join(dir, file), "utf8"));
    } catch (error) {
      throw new Error("calmer: " + file + " cannot be read: " + error.message);
    }
  }
  return data;
}

export function checkGuardData(data) {
  return [
    ...checkRemoteRefs(data.remoteRefs),
    ...checkSendForms(data.sendForms),
    ...checkHookData(data),
    ...checkProtectedPaths(data.protectedPaths, data.hookSwitches),
    ...checkReaders(data.readers),
  ];
}
