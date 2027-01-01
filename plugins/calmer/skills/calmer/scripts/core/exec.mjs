import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants, readFileSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, delimiter, isAbsolute, join, sep } from "node:path";
import { toolPathsFile } from "./paths.mjs";
import { commandAllowed } from "./drift/allowlist.mjs";

export const ALLOWED_TOOLS = Object.freeze(["git", "gh", "ps"]);
export const SHELL = "/bin/sh";
export const CLIENT_NAMES = Object.freeze(["claude", "codex", "omp"]);
export const UNKNOWN_CLIENT = "unknown";
const MAX_DEPTH = 64;
const MAX_BUFFER = 64 * 1024 * 1024;
const SYNTAX_TIMEOUT_MS = 10_000;
const SYNTAX_FALLBACK = "the shell found a syntax error";
const NODE_TEST_TIMEOUT_MS = 10 * 60 * 1000;
const CONTRIB_FOLDER = "contrib";
const PROC_STAT_ROW = /^\d+ \((.*)\) \S+ (\d+)(?: |$)/s;

export class ExecRefused extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "ExecRefused";
  }
}

const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

const below = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

export function cleanPath(pathValue, { roots = [] } = {}) {
  const barred = roots.filter(Boolean).flatMap((root) => [root, real(root)]);
  return String(pathValue ?? "")
    .split(delimiter)
    .filter((entry) => isAbsolute(entry) && !barred.some((root) => below(entry, root) || below(real(entry), root)))
    .join(delimiter);
}

function recordedBinary(home, tool, read) {
  if (!ALLOWED_TOOLS.includes(tool)) throw new ExecRefused(`${tool} is not a program that calmer runs (${ALLOWED_TOOLS.join(", ")})`);
  let record;
  try {
    record = JSON.parse(read(toolPathsFile(home), "utf8"));
  } catch {
    throw new ExecRefused(`there is no readable record of ${tool}: run calmer doctor`);
  }
  const path = record?.[tool];
  if (typeof path !== "string" || !isAbsolute(path)) throw new ExecRefused(`there is no recorded ${tool}: run calmer doctor`);
  try {
    accessSync(path, constants.X_OK);
    if (!statSync(path).isFile()) throw new Error("not a file");
  } catch {
    throw new ExecRefused(`the recorded ${tool} is missing or not executable: run calmer doctor`);
  }
  return path;
}

function clientCommand(tool, args) {
  if (!commandAllowed([tool, ...args]).allowed) throw new ExecRefused(`${tool} runs only with the read-only arguments that calmer drift lists`);
  return tool;
}

const asksToInherit = (stdio) => stdio !== undefined && JSON.stringify(stdio).includes("inherit");

function checkedScript(path) {
  if (typeof path !== "string" || !isAbsolute(path)) throw new ExecRefused("a script to check is given by an absolute path");
  let isFile = false;
  try {
    isFile = statSync(path).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) throw new ExecRefused(`${path} is not a file, so there is nothing to check`);
  return path;
}

function checkedTestFolder(home, dir) {
  if (typeof dir !== "string" || !isAbsolute(dir)) throw new ExecRefused("a test run is given by an absolute folder path");
  const root = real(join(real(home), CONTRIB_FOLDER));
  let folder;
  try {
    folder = realpathSync(dir);
    if (!statSync(folder).isDirectory()) throw new Error("not a folder");
  } catch {
    throw new ExecRefused(`${dir} is not a folder, so there are no tests to run`);
  }
  if (folder === root || !below(folder, root)) throw new ExecRefused(`${dir} is not inside ${root}, so no tests run there`);
  return folder;
}

export function createExec({ home, roots = [], env = process.env, read = readFileSync, procRoot = "/proc", spawnSyncImpl = spawnSync, spawnImpl = spawn } = {}) {
  const binary = (tool) => recordedBinary(home, tool, read);
  const commandFor = (tool, args) => (CLIENT_NAMES.includes(tool) ? clientCommand(tool, args) : binary(tool));
  const childEnv = (overlay = {}) => ({ ...env, ...overlay, PATH: cleanPath(overlay.PATH ?? env.PATH, { roots: [...roots, tmpdir()] }) });

  function run(tool, args = [], { cwd, input, timeout, env: overlay, stdio } = {}) {
    if (asksToInherit(stdio)) throw new ExecRefused("a child's output is always piped, never inherited");
    const result = spawnSyncImpl(commandFor(tool, args), args, {
      cwd, input, timeout, env: childEnv(overlay), encoding: "utf8", maxBuffer: MAX_BUFFER, stdio: ["pipe", "pipe", "pipe"],
    });
    return { status: result.status, signal: result.signal ?? null, stdout: result.stdout ?? "", stderr: result.stderr ?? "", error: result.error ?? null };
  }

  function execStream(command, args = [], { onChunk, signal, env: overlay, cwd } = {}) {
    return new Promise((resolve) => {
      let path;
      try {
        path = binary(command);
      } catch (error) {
        resolve({ status: null, stopped: false, refused: error.message });
        return;
      }
      const child = spawnImpl(path, args, { cwd, env: childEnv(overlay), stdio: ["ignore", "pipe", "pipe"] });
      let stopped = false;
      const stop = () => {
        stopped = true;
        child.kill("SIGKILL");
        child.stdout.destroy();
        child.stderr.destroy();
      };
      if (signal?.aborted) stop();
      else signal?.addEventListener("abort", stop, { once: true });
      child.stdout.on("data", (chunk) => onChunk?.(chunk, "stdout"));
      child.stderr.on("data", (chunk) => onChunk?.(chunk, "stderr"));
      child.on("error", () => resolve({ status: null, stopped }));
      child.on("close", (code) => {
        signal?.removeEventListener("abort", stop);
        resolve({ status: code, stopped });
      });
    });
  }

  function nodeTest(dir) {
    const folder = checkedTestFolder(home, dir);
    const contribRoot = join(real(home), CONTRIB_FOLDER);
    const result = spawnSyncImpl(process.execPath, ["--test"], {
      cwd: folder, timeout: NODE_TEST_TIMEOUT_MS, env: { PATH: cleanPath(env.PATH, { roots: [tmpdir(), contribRoot] }), HOME: folder }, encoding: "utf8", maxBuffer: MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"],
    });
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ? `${result.error.message}\n` : ""}`;
    return { ok: result.status === 0 && !result.error, code: result.status ?? null, output };
  }

  function shellSyntax(path) {
    const script = checkedScript(path);
    const result = spawnSyncImpl(SHELL, ["-n", script], {
      timeout: SYNTAX_TIMEOUT_MS, env: { PATH: cleanPath(env.PATH, { roots: [tmpdir()] }) }, encoding: "utf8", maxBuffer: MAX_BUFFER, stdio: ["ignore", "pipe", "pipe"],
    });
    const ok = result.status === 0 && !result.error;
    if (ok) return { ok, message: "" };
    return { ok, message: result.error?.message ?? (String(result.stderr ?? "").trim() || SYNTAX_FALLBACK) };
  }

  function psRow(pid) {
    const result = run("ps", ["-o", "ppid=,comm=", "-p", String(pid)]);
    if (result.status !== 0) return null;
    const match = /^\s*(\d+)\s+(.+?)\s*$/m.exec(result.stdout);
    return match === null ? null : { ppid: Number(match[1]), comm: match[2] };
  }

  function kernelRow(pid) {
    let text;
    try {
      text = readFileSync(join(procRoot, String(pid), "stat"), "utf8");
    } catch {
      return null;
    }
    const match = PROC_STAT_ROW.exec(text);
    return match === null ? null : { ppid: Number(match[2]), comm: match[1] };
  }

  const processRow = (pid) => psRow(pid) ?? kernelRow(pid);

  function clientAncestor({ start = process.ppid } = {}) {
    let pid = start;
    for (let depth = 0; depth < MAX_DEPTH && pid > 1; depth += 1) {
      let row;
      try {
        row = processRow(pid);
      } catch {
        return UNKNOWN_CLIENT;
      }
      if (row === null) return UNKNOWN_CLIENT;
      const name = basename(row.comm).replace(/^-/, "");
      if (CLIENT_NAMES.includes(name)) return name;
      pid = row.ppid;
    }
    return pid > 1 ? UNKNOWN_CLIENT : null;
  }

  return Object.freeze({ run, execStream, clientAncestor, binary, shellSyntax, nodeTest });
}

export function boundedExec(exec, budgetMs, clock = Date.now) {
  const endsAt = clock() + budgetMs;
  let cut = false;
  const run = (tool, args, options = {}) => {
    const left = endsAt - clock();
    if (left <= 0) {
      cut = true;
      return { status: null, signal: "SIGTERM", stdout: "", stderr: "", error: { code: "ETIMEDOUT" } };
    }
    return exec.run(tool, args, { ...options, timeout: Math.min(options.timeout ?? left, left) });
  };
  return { run, wasCut: () => cut, left: () => Math.max(0, endsAt - clock()) };
}
