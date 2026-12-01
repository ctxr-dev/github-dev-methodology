import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { cleanPath } from "../exec.mjs";
import { warn } from "./lines.mjs";

export function droppedEntries(pathValue, roots) {
  const kept = new Set(cleanPath(pathValue, { roots }).split(delimiter));
  return String(pathValue ?? "").split(delimiter).filter((entry) => !kept.has(entry)).map((entry) => (entry === "" ? "(an empty entry)" : entry));
}

export function pathDropLines(ports) {
  const roots = ports.pathRoots ?? [tmpdir(), ports.repoRoot, ports.home === null ? null : join(ports.home, "worktrees")].filter(Boolean);
  const dropped = droppedEntries(ports.env.PATH, roots);
  if (dropped.length === 0) return [];
  return [warn("path.dropped", `Calmer left these entries out of the PATH that it gives its programs, because each one is relative or below this repository, a worktree or the temp folder: ${dropped.join(", ")}. A program planted there is never run.`)];
}
