import { existsSync, mkdirSync, readdirSync, realpathSync } from "node:fs";
import { dirname } from "node:path";
import { LAYER_KIND, emptyLayer, layerPath } from "../config/layers.mjs";
import { parseRemote } from "../identity.mjs";
import { UPSTREAM, UPSTREAM_SLUG, UPSTREAM_URL, cloneDir } from "./record.mjs";

export const NOREPLY_HOST = "users.noreply.github.com";
export const NO_PUSH_URL = "calmer-never-pushes-to-the-upstream";
export const CONTRIBUTION_PROFILE = "oss-tracking";
const CLONE_TIMEOUT_MS = 300_000;
const NO_PROMPT = Object.freeze({ GIT_TERMINAL_PROMPT: "0" });
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const DIGITS = /^\d+$/;
const first = (text) => String(text ?? "").trim().split("\n")[0];

export function noreplyAddress({ id, login }) {
  if (!DIGITS.test(String(id))) throw new Error("calmer: the GitHub account id is not numeric, so no noreply address can be made");
  if (!LOGIN.test(String(login))) throw new Error("calmer: the GitHub login does not look like a login, so no noreply address can be made");
  return `${id}+${login}@${NOREPLY_HOST}`;
}

export const contributionBranch = (key) => (DIGITS.test(key) ? `fix/issue-${key}` : `fix/${key.toLowerCase()}`);

function isUpstream(url) {
  const found = parseRemote(url);
  return found !== null && found.host === UPSTREAM.host && found.owner.toLowerCase() === UPSTREAM.owner && found.repo.toLowerCase() === UPSTREAM.repo;
}

function cloneProblem(git, path) {
  if (!existsSync(path)) return `${path} does not exist`;
  const top = git.text(path, ["rev-parse", "--show-toplevel"]);
  if (top === null || realpathSync(top) !== realpathSync(path)) return `${path} is not the top folder of a git clone`;
  return isUpstream(git.text(path, ["config", "--get", "remote.origin.url"])) ? null : `the origin of ${path} is not ${UPSTREAM_SLUG}`;
}

function configure(git, path, viewer) {
  const address = noreplyAddress(viewer);
  const settings = [["user.name", address], ["user.email", address], ["commit.gpgsign", "false"], ["tag.gpgsign", "false"], ["remote.origin.pushurl", NO_PUSH_URL]];
  for (const [key, value] of settings) {
    const done = git.run(path, ["config", "--local", "--replace-all", key, value]);
    if (done.status !== 0) throw new Error(`calmer: git could not write ${key} into the local config of the clone: ${first(done.stderr)}`);
  }
}

const isEmptyFolder = (path) => existsSync(path) && readdirSync(path).length === 0;

export function prepareClone({ git, home, viewer, clonePath = null }) {
  const path = clonePath ?? cloneDir(home);
  const present = existsSync(path) && !isEmptyFolder(path);
  if (present || clonePath !== null) {
    const problem = cloneProblem(git, path);
    if (problem !== null) return { ok: false, reason: problem };
    configure(git, path, viewer);
    return { ok: true, path, created: false };
  }
  noreplyAddress(viewer);
  mkdirSync(dirname(path), { recursive: true });
  const made = git.run(dirname(path), ["clone", "--origin", "origin", "--", UPSTREAM_URL, path], { timeout: CLONE_TIMEOUT_MS, env: NO_PROMPT });
  if (made.status !== 0) return { ok: false, reason: `git could not clone ${UPSTREAM_SLUG}: ${first(made.stderr)}` };
  configure(git, path, viewer);
  return { ok: true, path, created: true };
}

export async function ensureRepoLayer({ atomic, home, identity = UPSTREAM }) {
  const path = layerPath(home, "repo", identity);
  if (atomic.readKind(LAYER_KIND, path).status === "ok") return { written: false };
  await atomic.writeKind(LAYER_KIND, path, { ...emptyLayer("repo", identity), active: true, set: { profile: CONTRIBUTION_PROFILE } });
  return { written: true };
}
