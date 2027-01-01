import { readFileSync } from "node:fs";
import { join } from "node:path";
import { WORKTREES_ROOT_KEY, legacyWorktreesRoot, recordedWorktreesRoot, worktreesDir, worktreesRoot, worktreesRootOverlap } from "../paths.mjs";
import { clientWorktreeRoots } from "../worktrees/client-roots.mjs";
import { movedFolderChecks } from "../worktrees/orphan-layers.mjs";

const real = (text) => String(text ?? "").replace(/\/+$/, "");
const inside = (path, root) => real(path) === real(root) || real(path).startsWith(`${real(root)}/`);

function recordedValue(home) {
  try {
    return JSON.parse(readFileSync(join(home, "config.json"), "utf8"))?.set?.[WORKTREES_ROOT_KEY];
  } catch {
    return undefined;
  }
}

export function worktreeOverrideCheck(repository) {
  if (repository?.worktreeOriginDiffers !== true) return { id: "worktree-origin", level: "ok", message: "this worktree reads the same origin as the common config" };
  return { id: "worktree-origin", level: "warn", message: "this worktree overrides remote.origin.url through extensions.worktreeConfig, so it differs from the common config" };
}

export function clientRootChecks({ home, env = {}, ompBase = null, codexRoot = null }) {
  const calmer = worktreesRoot(home);
  const sources = [["OMP_WORKTREE_DIR", env.OMP_WORKTREE_DIR], ["worktree.base", ompBase], ["the Codex worktree root", codexRoot]];
  const found = sources.filter(([, value]) => typeof value === "string" && value !== "" && (inside(value, calmer) || inside(calmer, value)));
  if (found.length === 0) return [{ id: "client-roots", level: "ok", message: `no client worktree root points at the Calmer root (read: OMP worktree.base ${ompBase ?? "not set"}, Codex worktree root ${codexRoot ?? "not known"}; the OMP project settings are not read)` }];
  return found.map(([name, value]) => ({ id: "client-roots", level: "warn", message: `${name} is ${value}, which is the Calmer worktrees root or holds it: OMP clear deletes unknown folders there as orphans` }));
}

export function snippetsFor({ home, identity }) {
  const dir = worktreesDir(home, identity);
  return {
    dir,
    claude: JSON.stringify({ permissions: { additionalDirectories: [dir] } }),
    codex: `writable_roots = [${JSON.stringify(dir)}]`,
  };
}

export function worktreesRootCheck({ home }) {
  const root = worktreesRoot(home);
  if (worktreesRootOverlap(home, root) !== null) return { id: "worktrees-root", level: "fail", message: `worktrees root ${root} overlaps the Calmer home ${home}: set a folder that is not inside it and does not hold it with calmer config set --scope global worktrees.root <absolute folder>` };
  const recorded = recordedValue(home);
  if (recorded !== undefined && recordedWorktreesRoot(home) === null) return { id: "worktrees-root", level: "warn", message: `the recorded worktrees root ${JSON.stringify(recorded)} is not an absolute folder, so worktrees live in ${root}, the legacy folder inside the Calmer home: set an absolute folder with calmer config set --scope global worktrees.root <absolute folder>` };
  const where = root === legacyWorktreesRoot(home) ? "the legacy folder inside the Calmer home: no root is recorded" : "the root recorded in the Calmer home config";
  return { id: "worktrees-root", level: "ok", message: `worktrees live in ${root} (${where})` };
}

export function worktreesLeasesChecks(context) {
  const checks = [worktreeOverrideCheck(context.repository), worktreesRootCheck(context), ...clientRootChecks(context)];
  if (context.identity !== undefined) {
    const snippets = snippetsFor(context);
    checks.push({ id: "client-snippets", level: "info", message: `Claude additionalDirectories entry: ${snippets.claude}; Codex line: ${snippets.codex}` });
  }
  return checks;
}

const LINE_LEVELS = Object.freeze({ ok: "ok", info: "ok", warn: "warn" });
const GIT_WORKTREE_CONFIG = /^file:\S*config\.worktree\s/;

function originOverride({ exec, cwd }) {
  try {
    exec.binary("git");
  } catch (error) {
    if (error?.name === "ExecRefused") return undefined;
    throw error;
  }
  const found = exec.run("git", ["config", "--show-origin", "--get", "remote.origin.url"], { cwd });
  return found.status === 0 ? { worktreeOriginDiffers: GIT_WORKTREE_CONFIG.test(found.stdout) } : undefined;
}

export function doctorChecks(ports) {
  if (ports.home === null) return [];
  const repository = originOverride(ports);
  const found = worktreesLeasesChecks({ repository, home: ports.home, env: ports.env, identity: ports.identity ?? undefined, ...clientWorktreeRoots({ account: ports.account ?? null, env: ports.env ?? {} }) });
  const kept = repository === undefined ? found.filter((entry) => entry.id !== "worktree-origin") : found;
  return [...kept, ...movedFolderChecks(ports)].map(({ id, level, message }) => ({ id, level: LINE_LEVELS[level] ?? "fail", message }));
}
