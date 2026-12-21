import { accessSync, constants, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { lastFailure, preCanary, readStamp, resultCanary, runningClient } from "./canary.mjs";
import { fail, ok, warn } from "./lines.mjs";
import { ago, clientName, clock } from "./text.mjs";

const SYNTAX_CAP = 160;
export const HUNG_NODE_LINE = "If the hook fails before it answers, file edits go through; only shell commands on Calmer's list are blocked.";
export const CODEX_TRUST_ADVICE = "Codex skips a hook that has no trust record until you trust it in /hooks: the interactive CLI prints a warning at startup that tells you to open /hooks and codex exec prints none, and Codex fails open on a hook error. A plugin update needs a new trust. Trust the hooks of the plugin in /hooks.";

export const launcherPathOf = (scriptPath) => join(dirname(scriptPath), "clients", "launcher.sh");

const firstLine = (text) => String(text).split("\n")[0].trim().slice(0, SYNTAX_CAP);

function launcherState(path) {
  try {
    if (!statSync(path).isFile()) return "missing";
    accessSync(path, constants.X_OK);
    return "ready";
  } catch (error) {
    return error.code === "EACCES" ? "not-executable" : "missing";
  }
}

export function launcherProblem(ports) {
  const path = launcherPathOf(ports.scriptPath);
  const state = launcherState(path);
  if (state === "missing") return `the launcher is missing at ${path}`;
  if (state === "not-executable") return `the launcher at ${path} is not executable`;
  try {
    const syntax = ports.exec.shellSyntax(path);
    return syntax.ok ? null : `the launcher at ${path} fails sh -n (${firstLine(syntax.message)})`;
  } catch (error) {
    return `the launcher at ${path} could not be checked: ${firstLine(error.message)}`;
  }
}

const LIKELY_CAUSES = (name) => `Likely causes: the hook did not run, node is missing from the PATH that ${name} gives its hooks, node is too old, or this account has no entry in the account database.`;

function canaryProblem(ports, adapter, found) {
  const name = clientName(adapter.id);
  if (found.state === "read-only") return warn("hooks.stamps", `Hooks: the folder ${join(ports.home, "state")} is read-only, so Calmer cannot tell whether the hook ran on ${name}.`);
  if (found.state !== "red") return null;
  const seen = found.at === null ? "No hook call from it was ever seen" : `The last hook call was ${ago(found.at, ports.now)}`;
  const advice = adapter.id === "codex" ? `${LIKELY_CAUSES(name)} ${CODEX_TRUST_ADVICE}` : LIKELY_CAUSES(name);
  return fail("hooks.canary", `Hooks: no hook call from ${name} was seen in the last minute. ${seen}. ${advice}`);
}

function resultProblem(ports, adapter, found) {
  if (found.state !== "red") return null;
  const since = found.post === null ? "no result hook has ever run" : `the last result hook ran ${ago(found.post, ports.now)}`;
  return fail("hooks.result", `Hooks: the result hook of ${clientName(adapter.id)} is not running: the last tool call was ${ago(found.pre, ports.now)}, and ${since}. Tool results are not masked until it runs.`);
}

function failureProblem(ports, adapter) {
  const at = lastFailure(ports, adapter);
  if (at === null) return null;
  return warn("hooks.failure", `The hook failed; the last failure was ${clock(at)} (${clientName(adapter.id)}, ${ago(at, ports.now)}). ${HUNG_NODE_LINE}`);
}

function stampDetail(ports, adapter, running) {
  const age = (kind) => {
    const at = readStamp(ports, kind, adapter.id);
    return at === null ? "none" : ago(at, ports.now);
  };
  const live = preCanary(ports, adapter, running).state;
  return `${clientName(adapter.id)}: live check ${live}; PreToolUse stamp ${age("hook-pre")}, doctor stamp ${age("hook-doctor")}, result stamp ${age("hook-post")}`;
}

function summary(ports, running, adapters) {
  const details = adapters.map((adapter) => stampDetail(ports, adapter, running));
  if (running !== null) return ok("hooks", `Hooks: ok on ${clientName(running.id)}`, details);
  return ok("hooks", "Hooks: the launcher is fine; the live hook is not checked from a plain terminal", details);
}

export function hooksLines(ports) {
  const found = [];
  const launcher = launcherProblem(ports);
  if (launcher !== null) found.push(fail("hooks.launcher", `Hooks: ${launcher}. Install the plugin again.`));
  if (ports.home === null) return found.length > 0 ? found : [ok("hooks", "Hooks: not configured; the hook check starts after calmer init")];
  const adapters = [...ports.clients.values()];
  const running = runningClient(ports);
  for (const adapter of adapters) {
    found.push(canaryProblem(ports, adapter, preCanary(ports, adapter, running)), resultProblem(ports, adapter, resultCanary(ports, adapter)), failureProblem(ports, adapter));
  }
  const problems = found.filter((entry) => entry !== null);
  return problems.length > 0 ? problems : [summary(ports, running, adapters)];
}
