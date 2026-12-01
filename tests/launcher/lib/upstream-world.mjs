import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { sharedAtomicOf } from "../../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { emptyLayer, setKey, writeLayer } from "../../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { loadRegistry } from "../../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { IDENTITY, seedDriftState } from "./scoped-home.mjs";
import { masker } from "./secret-env.mjs";

const GIT = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
const LOCKS = ["commit", "push", "pr", "merge", "auto_merge"];
const LOAD_PROOF_DEADLINE_MS = 120000;

export const UPSTREAM = "ctxr-dev/calmer";
export const OWN_REPO = "alex/own-project";
export const SECRET_REPO = "acme-secret-repo";
export const FIX_RECORD = Object.freeze({ v: 2, id: "FIX-1", key: "FIX-1", login: "patricia-pat", branch: "fix/fix-1", state: "started", mode: null, pull: 7, issue: null, fork: null });
export const AUTHORITIES = Object.freeze(["ask", "scoped", "never"]);

export function folder(t, label) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `calmer-ug-${label}-`)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function put(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

export function gitRepo(t, { origin = null, label = "repo" } = {}) {
  const dir = folder(t, label);
  const run = (...args) => execFileSync(GIT, args, { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" }, encoding: "utf8" });
  run("init", "-q", "-b", "main");
  if (origin !== null) run("remote", "add", "origin", origin);
  return dir;
}

async function setUpHome(home, authority) {
  mkdirSync(join(home, "state"), { recursive: true });
  const registry = loadRegistry(join(ASSETS_DIR, "registry"));
  const atomic = sharedAtomicOf();
  const global = { home, scope: "global", identity: IDENTITY, atomic, registry };
  for (const lock of LOCKS) await setKey({ ...global, key: `permissions.${lock}`, value: authority });
  await writeLayer({ home, scope: "repo", identity: IDENTITY, atomic, layer: { ...emptyLayer("repo", IDENTITY), active: true } });
  await seedDriftState(home);
}

function mergeSettings(home, settings) {
  const path = join(home, "config.json");
  const document = JSON.parse(readFileSync(path, "utf8"));
  put(path, JSON.stringify({ ...document, set: { ...document.set, ...settings } }));
}

export async function upstreamWorld(t, { authority = "ask", records = [FIX_RECORD], settings = {} } = {}) {
  const acct = folder(t, "acct");
  const home = folder(t, "home");
  const cwd = folder(t, "cwd");
  put(join(acct, ".gitconfig"), "[user]\n\tname = Real Person\n\temail = real.person@acme.test\n");
  put(join(home, "state", "tool-paths"), JSON.stringify({ git: GIT }));
  for (const record of records) put(join(home, "contrib", record.id, "record.json"), JSON.stringify(record));
  mkdirSync(join(home, "repos", "github.com", "acme-org", SECRET_REPO), { recursive: true });
  await setUpHome(home, authority);
  if (Object.keys(settings).length > 0) mergeSettings(home, settings);
  const exec = createExec({ home, env: { PATH: process.env.PATH, LANG: "C" } });
  const who = { home: acct, user: "patricia" };
  const ports = (over = {}) => ({ account: home, home, identity: IDENTITY, exec, masker, now: Date.now, script: "/p/scripts/calmer.mjs", who, cwd, deadlineMs: LOAD_PROOF_DEADLINE_MS, ...over });
  return { acct, home, cwd, exec, who, ports };
}
