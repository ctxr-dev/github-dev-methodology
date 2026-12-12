import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { loadForeignRoots, resolveRoots } from "./foreign.mjs";

const WORKTREE_BLOCK = /^worktree:\s*(#.*)?$/;
const BASE_LINE = /^\s+base:\s*(.*)$/;
const TOP_LEVEL_LINE = /^[^\s#]/;

const unquoted = (value) => value.replace(/^(["'])(.*)\1(\s+#.*)?$/, "$2").replace(/\s+#.*$/, "").trim();

function absoluteOrNull(value, account) {
  if (value === "~" || value.startsWith("~/")) return account === null ? null : join(account, value.slice(1));
  return isAbsolute(value) ? value : null;
}

export function parseOmpWorktreeBase(text, account) {
  let inBlock = false;
  for (const line of String(text).split(/\r?\n/)) {
    if (WORKTREE_BLOCK.test(line)) inBlock = true;
    else if (TOP_LEVEL_LINE.test(line)) inBlock = false;
    else if (inBlock && BASE_LINE.test(line)) {
      const value = unquoted(BASE_LINE.exec(line)[1]);
      return value === "" ? null : absoluteOrNull(value, account);
    }
  }
  return null;
}

function ompBaseOf({ account, env }) {
  const agentFolder = env.PI_CODING_AGENT_DIR ?? (account === null ? null : join(account, ".omp", "agent"));
  if (agentFolder === null) return null;
  try {
    return parseOmpWorktreeBase(readFileSync(join(agentFolder, "config.yml"), "utf8"), account);
  } catch {
    return null;
  }
}

function codexRootOf({ account, env }) {
  const codexHome = env.CODEX_HOME ?? (account === null ? null : join(account, ".codex"));
  if (codexHome === null) return null;
  const roots = loadForeignRoots().filter((root) => root.base === "codex-home" && root.owner === "codex");
  const [worktrees] = resolveRoots({ roots, repoRoot: null, accountHome: account, env: { CODEX_HOME: codexHome } });
  return worktrees?.dir ?? null;
}

export function clientWorktreeRoots({ account = null, env = {} }) {
  return { ompBase: ompBaseOf({ account, env }), codexRoot: codexRootOf({ account, env }) };
}
