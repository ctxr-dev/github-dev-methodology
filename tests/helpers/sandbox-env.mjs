import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DEFAULT_HOME_NAME, SENTINEL_NAME } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";

export const CONFIG_VARIABLES = Object.freeze([
  "HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME",
  "CLAUDE_CONFIG_DIR", "CODEX_HOME", "PI_CODING_AGENT_DIR", "GIT_CONFIG_GLOBAL", "GH_CONFIG_DIR",
]);
export const REFUSED_VARIABLES = Object.freeze(["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "GH_HOST", "GH_REPO", "CALMER_HOME"]);
const SYSTEM_PATH = Object.freeze(["/usr/bin", "/bin"]);
const GIT_CONFIG = "[user]\n\tname = Sandbox\n\temail = sandbox@example.invalid\n[init]\n\tdefaultBranch = main\n[protocol \"file\"]\n\tallow = always\n[advice]\n\tdetachedHead = false\n";
const GH_TIMEOUT_MS = 30_000;

function layout(root) {
  const home = join(root, "home");
  return {
    home,
    xdgConfig: join(home, ".config"), xdgData: join(home, ".local", "share"), xdgState: join(home, ".local", "state"), xdgCache: join(home, ".cache"),
    claude: join(home, ".claude"), codex: join(home, ".codex"), omp: join(home, ".omp", "agent"),
    gitConfig: join(root, "gitconfig"), ghConfig: join(root, "gh"),
  };
}

export function buildEnvironment({ root, parentEnv = {}, pathDirs = [], extra = {} }) {
  const dirs = layout(root);
  const env = {
    PATH: [...pathDirs, dirname(process.execPath), ...SYSTEM_PATH].join(":"),
    HOME: dirs.home, XDG_CONFIG_HOME: dirs.xdgConfig, XDG_DATA_HOME: dirs.xdgData, XDG_STATE_HOME: dirs.xdgState, XDG_CACHE_HOME: dirs.xdgCache,
    CLAUDE_CONFIG_DIR: dirs.claude, CODEX_HOME: dirs.codex, PI_CODING_AGENT_DIR: dirs.omp,
    GIT_CONFIG_GLOBAL: dirs.gitConfig, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0",
    GH_CONFIG_DIR: dirs.ghConfig, GH_NO_UPDATE_NOTIFIER: "1", GH_PROMPT_DISABLED: "1", NO_COLOR: "1", TZ: "UTC", LANG: "C",
    ...extra,
  };
  for (const name of REFUSED_VARIABLES) if (name in extra) throw new Error(`sandbox: ${name} cannot be given to the sandbox`);
  for (const path of [dirs.home, dirs.xdgConfig, dirs.xdgData, dirs.xdgState, dirs.xdgCache, dirs.claude, dirs.codex, dirs.omp, dirs.ghConfig]) mkdirSync(path, { recursive: true });
  writeFileSync(dirs.gitConfig, GIT_CONFIG);
  return { env, dirs, dropped: REFUSED_VARIABLES.filter((name) => parentEnv[name] !== undefined) };
}

export function preflight({ env, cwd }) {
  const result = spawnSync("gh", ["auth", "status"], { env, cwd, encoding: "utf8", timeout: GH_TIMEOUT_MS });
  if (result.error) return { ran: false, reason: result.error.code ?? result.error.message };
  if (result.status === 0) throw new Error(`sandbox pre-flight failed: gh auth status succeeds inside the sandbox, so a login leaks in: ${result.stdout.split("\n")[0]}`);
  return { ran: true, status: result.status };
}

function writeAccount(account, configured) {
  const home = join(account, DEFAULT_HOME_NAME);
  if (configured) {
    mkdirSync(home, { recursive: true });
    writeFileSync(join(account, SENTINEL_NAME), `${home}\n`);
  }
  return home;
}

export function createSandbox(t, { parentEnv = process.env, configured = true, pathDirs = [], extraEnv = {}, runPreflight = true } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "calmer-sandbox-")));
  const account = realpathSync(mkdtempSync(join(tmpdir(), "calmer-account-")));
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(account, { recursive: true, force: true });
  });
  const { env, dirs, dropped } = buildEnvironment({ root, parentEnv, pathDirs, extra: extraEnv });
  const calmerHome = writeAccount(account, configured);
  const run = (command, args, { cwd = dirs.home, input = "", extra = {} } = {}) => {
    const result = spawnSync(command, args, { cwd, env: { ...env, ...extra }, input, encoding: "utf8" });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr, error: result.error };
  };
  const addOrigin = (slug, { host = "github.com" } = {}) => {
    const path = join(root, "origins", host, `${slug}.git`);
    mkdirSync(dirname(path), { recursive: true });
    run("git", ["init", "--bare", "-q", "-b", "main", path]);
    run("git", ["config", "receive.denyNonFastForwards", "true"], { cwd: path });
    const url = `https://${host}/${slug}.git`;
    appendFileSync(dirs.gitConfig, `[url "${path}"]\n\tinsteadOf = ${url}\n\tinsteadOf = https://${host}/${slug}\n`);
    return { url, path };
  };
  const sandbox = {
    root, account, calmerHome, sentinel: join(account, SENTINEL_NAME), env, dirs, dropped, run, addOrigin,
    git: (args, options) => run("git", args, options),
    preflight: () => preflight({ env, cwd: dirs.home }),
  };
  if (runPreflight) sandbox.preflightResult = sandbox.preflight();
  return sandbox;
}
