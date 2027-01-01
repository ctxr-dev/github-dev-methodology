import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { productionContext } from "../../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { main } from "../../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { createFakeGh } from "../../helpers/fake-gh/install.mjs";
import { seedWorld } from "../../helpers/fake-gh/seed.mjs";
import { seededMasker } from "./masker.mjs";
import { SCRIPTS_DIR, tmpDir } from "./tmp.mjs";

export const SAFE_PATH = "/usr/bin:/bin";
export const GIT_ENV = Object.freeze({ GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" });
export const ORIGIN = "https://github.com/acme/widgets.git";
export const IDENTITY = Object.freeze({ host: "github.com", owner: "acme", repo: "widgets" });
export const CALMER = join(SCRIPTS_DIR, "calmer.mjs");
export const layerOf = (set, active = true, host = "github.com") => ({ v: 2, scope: `repo:${host}/acme/widgets`, set, active });
export const SOLO = layerOf({ profile: "solo" });

const PRELOAD = pathToFileURL(join(import.meta.dirname, "scoped-account.preload.mjs")).href;
const which = (name) => execFileSync("/bin/sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).trim();

export const gitIn = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...GIT_ENV } }).trim();

function loginShim(dir, fakeBin, login) {
  const path = join(dir, "gh");
  writeFileSync(path, `#!/bin/sh\nif [ "$1" = "api" ] && [ "$2" = "user" ]; then\n  echo ${login}\n  exit 0\nfi\nexec '${fakeBin}/gh' "$@"\n`);
  chmodSync(path, 0o755);
  return path;
}

export function composeWorld(t, { configured = true, record = true, layer = SOLO, layerText = null, origin = ORIGIN, host = "github.com", extraEnv = {}, registry, keyRegistry, repos = ["acme/widgets"], assertSendable = async () => {}, makeScheduler = null } = {}) {
  const base = tmpDir(t, "compose-");
  const account = join(base, "account");
  const home = join(account, ".calmer");
  const repo = join(base, "repo");
  const plain = join(base, "plain");
  const shimDir = join(base, "shim");
  const fake = createFakeGh(t, { world: seedWorld({ viewer: { login: "meshin-dev" }, repos }) });
  const env = { PATH: SAFE_PATH, ...GIT_ENV, ...fake.env, ...extraEnv };
  const layerPath = join(home, "repos", host, "acme", "widgets", "config.json");
  for (const dir of [repo, plain, shimDir]) mkdirSync(dir, { recursive: true });
  gitIn(repo, "init", "-q", "-b", "trunk");
  if (origin !== null) gitIn(repo, "remote", "add", "origin", origin);

  function configure() {
    mkdirSync(join(home, "state"), { recursive: true });
    writeFileSync(join(account, ".calmer.configured"), `${home}\n`);
    if (record) writeFileSync(join(home, "state", "tool-paths"), JSON.stringify({ git: which("git"), gh: loginShim(shimDir, fake.binDir, "meshin-dev"), ps: which("ps") }));
    if (layer === null && layerText === null) return;
    mkdirSync(join(layerPath, ".."), { recursive: true });
    writeFileSync(layerPath, layerText ?? `${JSON.stringify(layer, null, 2)}\n`);
  }
  if (configured) configure();

  const captured = () => {
    const written = { out: [], err: [] };
    const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker: seededMasker() });
    return { output, written };
  };
  const seams = (cwd) => ({ account, env, cwd, assertSendable, makeScheduler, ...(registry === undefined ? {} : { registry }), ...(keyRegistry === undefined ? {} : { keyRegistry }) });
  const context = async (cwd = repo) => productionContext(seams(cwd))({ output: captured().output, flags: { json: false, help: false }, args: [] });
  async function inProcess(argv, { cwd = repo } = {}) {
    const { output, written } = captured();
    const exit = await main(argv, { output, loadMasker: async () => seededMasker(), makeContext: productionContext(seams(cwd)) });
    return { exit, out: written.out.join(""), err: written.err.join("") };
  }
  function asProcess(argv, { cwd = repo, withAccount = true, path = SAFE_PATH, entry = CALMER, env: extraProcessEnv = {} } = {}) {
    const preload = withAccount ? ["--import", PRELOAD] : [];
    const processEnv = { PATH: path, ...GIT_ENV, ...fake.env, ...(withAccount ? { CALMER_TEST_ACCOUNT: account } : {}), ...extraProcessEnv };
    const result = spawnSync(process.execPath, [...preload, entry, ...argv], { cwd, env: processEnv, encoding: "utf8", timeout: 60000 });
    return { exit: result.status, out: result.stdout, err: result.stderr };
  }
  return { base, account, home, repo, plain, fake, env, layerPath, configure, context, inProcess, asProcess };
}
