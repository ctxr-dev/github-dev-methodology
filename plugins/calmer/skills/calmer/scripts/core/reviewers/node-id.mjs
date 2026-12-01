const READ_TIMEOUT_MS = 120_000;
const DEFAULT_HOSTS = Object.freeze([undefined, null, "github.com", "local"]);
const NO_ID_ANSWERS = Object.freeze(["", "null"]);
const TEAM = /^([^\s/]+)\/([^\s/]+)$/;

export function nodeIdEndpoint({ kind, who }) {
  if (typeof who !== "string" || who === "") return null;
  if (kind === "team") {
    const match = TEAM.exec(who);
    return match === null ? null : `orgs/${encodeURIComponent(match[1])}/teams/${encodeURIComponent(match[2])}`;
  }
  return `users/${encodeURIComponent(who)}`;
}

export function readCurrentNodeId({ exec, cwd, host }, reviewer) {
  const endpoint = nodeIdEndpoint(reviewer);
  if (endpoint === null) return { id: null, reason: "the entry has no valid who" };
  const hostArgs = DEFAULT_HOSTS.includes(host) ? [] : ["--hostname", host];
  try {
    const result = exec.run("gh", ["api", ...hostArgs, endpoint, "--jq", ".node_id"], { cwd, timeout: READ_TIMEOUT_MS });
    const id = result.status === 0 ? String(result.stdout).trim() : "";
    return NO_ID_ANSWERS.includes(id) ? { id: null, reason: `GitHub gave no id for ${reviewer.who}` } : { id, reason: null };
  } catch (error) {
    return { id: null, reason: String(error?.message ?? error) };
  }
}
