import { spawnSync } from "node:child_process";

export function shellSyntax(path) {
  const result = spawnSync("/bin/sh", ["-n", path], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const ok = result.status === 0 && !result.error;
  return { ok, message: ok ? "" : String(result.stderr ?? "").trim() || "syntax error" };
}
