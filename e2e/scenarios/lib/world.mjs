import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeGh } from "../../../tests/helpers/fake-gh/install.mjs";
import { seedWorld } from "../../../tests/helpers/fake-gh/seed.mjs";
import { createSandbox } from "../../../tests/helpers/sandbox-env.mjs";
import { findOnPath, firstRecordPs } from "../../../tests/tools/gate/client-ancestor.mjs";
import { STAMPS_ENV } from "./dispatch-stamp.mjs";
import { installProduct } from "./product.mjs";

const COMMAND_TIMEOUT_MS = 120_000;
const FRONT = fileURLToPath(new URL("./gh-front.mjs", import.meta.url));
const SHARED_HANDLERS = fileURLToPath(new URL("../../../tests/helpers/fake-gh/handlers/", import.meta.url));
const LOCAL_HANDLERS = fileURLToPath(new URL("./handlers/", import.meta.url));
const MAIN = fileURLToPath(new URL("./main.mjs", import.meta.url));
const CLAIM = fileURLToPath(new URL("./claim.mjs", import.meta.url));
const quoted = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;

function writeScript(path, text) {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
}

function installFront({ dir, realGit }) {
  mkdirSync(dir, { recursive: true });
  writeScript(join(dir, "gh"), `#!/bin/sh\nexec ${quoted(process.execPath)} ${quoted(FRONT)} "$@"\n`);
  writeScript(join(dir, "git"), `#!/bin/sh\n${quoted(realGit)} "$@"\ncode=$?\nif [ "$code" -eq 0 ] && [ -n "$E2E_KILL_ON" ]; then\n  case " $* " in\n    *" $E2E_KILL_ON "*) kill -9 "$PPID" ;;\n  esac\nfi\nexit "$code"\n`);
  return { gh: join(dir, "gh"), git: join(dir, "git") };
}

function mergeHandlers({ dir, local }) {
  mkdirSync(dir, { recursive: true });
  for (const name of readdirSync(SHARED_HANDLERS).filter((file) => file.endsWith(".mjs"))) symlinkSync(join(SHARED_HANDLERS, name), join(dir, name));
  for (const name of local) symlinkSync(join(LOCAL_HANDLERS, `${name}.mjs`), join(dir, `${name}.mjs`));
  return dir;
}

function writeRecords({ home, tools, pathValue }) {
  const state = join(home, "state");
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "tool-paths"), `${JSON.stringify({ git: tools.git, gh: tools.gh, ps: firstRecordPs() })}\n`);
  writeFileSync(join(state, "node-path"), `${realpathSync(process.execPath)}\n`);
  return findOnPath("git", pathValue);
}

const jsonLines = (path) => readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));

function collect(child, input, timeout) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      resolve({ status, signal, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

export function createWorld(t, { slugs = ["acme/widgets"], seed = {}, configured = true, handlers = [] } = {}) {
  const sandbox = createSandbox(t, { configured });
  const realGit = findOnPath("git", sandbox.env.PATH);
  const tools = installFront({ dir: join(sandbox.root, "e2e-bin"), realGit });
  const handlersDir = mergeHandlers({ dir: join(sandbox.root, "handlers"), local: handlers });
  const gh = createFakeGh(t, { world: seedWorld({ repos: slugs, ...seed }), handlersDir });
  const timingFile = join(sandbox.root, "gh-timing.jsonl");
  const stampsFile = join(sandbox.root, "gh-stamps.jsonl");
  writeFileSync(timingFile, "");
  writeFileSync(stampsFile, "");
  const product = installProduct({ root: sandbox.root, account: sandbox.account });
  const env = { ...sandbox.env, ...gh.env, E2E_GH_TIMING: timingFile, [STAMPS_ENV]: stampsFile, PATH: `${join(sandbox.root, "e2e-bin")}:${sandbox.env.PATH}` };
  if (configured) writeRecords({ home: sandbox.calmerHome, tools, pathValue: sandbox.env.PATH });
  const spawnOptions = (options) => ({ cwd: options.cwd ?? sandbox.dirs.home, env: { ...env, ...(options.extra ?? {}) } });
  const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, { ...spawnOptions(options), input: options.input ?? "", encoding: "utf8", timeout: options.timeout ?? COMMAND_TIMEOUT_MS });
    return { status: result.status, signal: result.signal, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  };
  const runAsync = (command, args, options = {}) => collect(spawn(command, args, { ...spawnOptions(options), stdio: ["pipe", "pipe", "pipe"] }), options.input ?? "", options.timeout ?? COMMAND_TIMEOUT_MS);
  const git = (args, options = {}) => run(realGit, args, options);
  const gitOk = (args, options = {}) => {
    const result = git(args, options);
    if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed (${result.status}): ${result.stderr}`);
    return result.stdout.trim();
  };

  function repo(slug = slugs[0], { files = { "README.md": "hello\n" } } = {}) {
    const { path: bare, url } = sandbox.addOrigin(slug);
    const dir = join(sandbox.root, "work", slug.replace("/", "-"));
    mkdirSync(dir, { recursive: true });
    gitOk(["init", "-q", "-b", "main"], { cwd: dir });
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(dir, name, ".."), { recursive: true });
      writeFileSync(join(dir, name), text);
    }
    gitOk(["add", "-A"], { cwd: dir });
    gitOk(["commit", "-q", "-m", "first"], { cwd: dir });
    gitOk(["remote", "add", "origin", url], { cwd: dir });
    gitOk(["push", "-q", "-u", "origin", "main"], { cwd: dir });
    gitOk(["remote", "set-head", "origin", "main"], { cwd: dir });
    return { dir: realpathSync(dir), bare, url, slug };
  }

  const calmerArgs = (args) => [product.calmer, ...args];
  const mainArgs = (args) => [MAIN, product.scripts, ...args];
  return {
    sandbox, gh, product, env, tools, account: sandbox.account, home: sandbox.calmerHome,
    run, runAsync, git, gitOk, repo,
    calmer: (args, options) => run(process.execPath, calmerArgs(args), options),
    calmerAsync: (args, options) => runAsync(process.execPath, calmerArgs(args), options),
    calmerGh: (args, options) => run(process.execPath, mainArgs(args), options),
    calmerGhAsync: (args, options) => runAsync(process.execPath, mainArgs(args), options),
    claim: (number, { cwd, actor = "agent", stopIfHeld = false }) => JSON.parse(run(process.execPath, [CLAIM, product.scripts, String(number), actor, stopIfHeld ? "stop" : "go"], { cwd }).stdout),
    killAfter: (subcommand) => ({ E2E_KILL_ON: subcommand }),
    calls: () => gh.calls(),
    timing: () => {
      const stamps = new Map(jsonLines(stampsFile).map((stamp) => [stamp.call, stamp]));
      return jsonLines(timingFile).map((entry) => ({ ...entry, ...stamps.get(entry.call) }));
    },
  };
}
