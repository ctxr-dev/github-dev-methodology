import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tokenClassOf } from "../init/token-line.mjs";
import { GITHUB_TOKEN_HOST, warn } from "./lines.mjs";

export const CALMER_PACKAGE = "@ctxr/calmer";
export const WAVE0_TOKEN_RECORD = "tests/fixtures/live/token/ruleset-undo.json";
const DEFAULT_FOLDER_ENV = Object.freeze(["GH_CONFIG_DIR", "GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "XDG_CONFIG_HOME"]);
const READ_TIMEOUT_MS = 60_000;

export const NO_BARRIER_REASONS = Object.freeze({
  ruleset: "its token can delete a ruleset",
  deployment: "its token can approve a deployment",
  login: "a login of yours that can do both is within its reach",
});

export const noBarrierText = (reason) => `In this repository the rulesets and the approval before publishing to npm are no barrier against your agent: ${reason}.`;

const DEFAULT_LOGIN_LIMIT = "Stated limit, not a refusal: an agent that unsets GH_CONFIG_DIR or reads the keychain reaches whatever login is there.";

const messageOf = (reason) => (reason === NO_BARRIER_REASONS.login ? `${noBarrierText(reason)} ${DEFAULT_LOGIN_LIMIT}` : noBarrierText(reason));

export function isCalmerRepository(root, read = readFileSync) {
  if (root === null || root === undefined) return false;
  try {
    return JSON.parse(read(join(root, "package.json"), "utf8")).name === CALMER_PACKAGE;
  } catch {
    return false;
  }
}

export function readWave0(root, read = readFileSync) {
  let text;
  try {
    text = read(join(root, WAVE0_TOKEN_RECORD), "utf8");
  } catch {
    return { state: "absent" };
  }
  try {
    const record = JSON.parse(text);
    return typeof record === "object" && record !== null && !Array.isArray(record) ? { state: "read", record } : { state: "unreadable" };
  } catch {
    return { state: "unreadable" };
  }
}

export function readLogin(ports) {
  const env = { ...Object.fromEntries(DEFAULT_FOLDER_ENV.map((name) => [name, undefined])), ...GITHUB_TOKEN_HOST };
  try {
    const found = ports.exec.run("gh", ["auth", "token"], { cwd: ports.cwd, timeout: READ_TIMEOUT_MS, env });
    if (found.status !== 0) return "none";
    return tokenClassOf(String(found.stdout).trim().slice(0, 12)) === "classic" ? "found" : "none";
  } catch {
    return "unread";
  }
}

export function noBarrierReason({ wave0, login }) {
  if (login === "found") return NO_BARRIER_REASONS.login;
  if (wave0?.rulesetDelete === "allowed") return NO_BARRIER_REASONS.ruleset;
  if (wave0?.deploymentApproval === "allowed") return NO_BARRIER_REASONS.deployment;
  return null;
}

export function noBarrierLines(ports) {
  if (!isCalmerRepository(ports.repoRoot, ports.read)) return [];
  const recorded = readWave0(ports.repoRoot, ports.read);
  const login = readLogin(ports);
  const lines = [];
  if (recorded.state === "unreadable") lines.push(warn("no-barrier.record", `The record of what the agent's token can do cannot be read: ${WAVE0_TOKEN_RECORD}.`));
  if (login === "unread") lines.push(warn("no-barrier.login", "In this repository doctor could not check whether a login of yours is within your agent's reach, because gh could not be run."));
  const reason = noBarrierReason({ wave0: recorded.record, login });
  if (reason !== null) lines.push(warn("no-barrier", messageOf(reason)));
  return lines;
}
