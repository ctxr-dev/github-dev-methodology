import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeGh } from "../../../tests/helpers/fake-gh/install.mjs";
import { seedWorld } from "../../../tests/helpers/fake-gh/seed.mjs";
import { createSandbox } from "../../../tests/helpers/sandbox-env.mjs";
import { findOnPath, firstRecordPs } from "../../../tests/tools/gate/client-ancestor.mjs";
import { installProduct } from "./product.mjs";

const COMMAND_TIMEOUT_MS = 120_000;
function writeRecords({ home, ghPath, pathValue }) {
  const state = join(home, "state");
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "tool-paths"), `${JSON.stringify({ git: findOnPath("git", pathValue), gh: ghPath, ps: firstRecordPs() })}\n`);
  writeFileSync(join(state, "node-path"), `${realpathSync(process.execPath)}\n`);
}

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

export function createWorld(t, { slugs = ["acme/widgets"], seed = {}, configured = true, records = true } = {}) {
  const gh = createFakeGh(t, { world: seedWorld({ repos: slugs, ...seed }) });
  const sandbox = createSandbox(t, { configured });
  const product = installProduct({ root: sandbox.root, account: sandbox.account });
  const env = { ...sandbox.env, ...gh.env, PATH: `${gh.binDir}:${sandbox.env.PATH}` };
  if (configured && records) writeRecords({ home: sandbox.calmerHome, ghPath: join(gh.binDir, "gh"), pathValue: env.PATH });
  const cwdOf = (options) => options.cwd ?? sandbox.dirs.home;
  const spawnOptions = (options) => ({ cwd: cwdOf(options), env: { ...env, ...(options.extra ?? {}) } });
  const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, { ...spawnOptions(options), input: options.input ?? "", encoding: "utf8", timeout: options.timeout ?? COMMAND_TIMEOUT_MS });
    return { status: result.status, signal: result.signal, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  };
  const runAsync = (command, args, options = {}) => collect(spawn(command, args, { ...spawnOptions(options), stdio: ["pipe", "pipe", "pipe"] }), options.input ?? "", options.timeout ?? COMMAND_TIMEOUT_MS);
  const git = (args, options = {}) => run("git", args, options);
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
  return {
    sandbox, gh, product, env, account: sandbox.account, home: sandbox.calmerHome,
    run, runAsync, git, gitOk, repo,
    calmer: (args, options) => run(process.execPath, calmerArgs(args), options),
    calmerAsync: (args, options) => runAsync(process.execPath, calmerArgs(args), options),
    calls: () => gh.calls(),
  };
}
