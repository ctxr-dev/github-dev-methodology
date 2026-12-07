const NO_TRANSPORT = "no GitHub transport is available";
const TEAM = /^([^\s/]+)\/([^\s/]+)$/;

export function nodeIdEndpoint({ kind, who }) {
  if (typeof who !== "string" || who === "") return null;
  if (kind === "team") {
    const match = TEAM.exec(who);
    return match === null ? null : `orgs/${encodeURIComponent(match[1])}/teams/${encodeURIComponent(match[2])}`;
  }
  return `users/${encodeURIComponent(who)}`;
}

export async function readCurrentNodeId({ transport }, reviewer) {
  const endpoint = nodeIdEndpoint(reviewer);
  if (endpoint === null) return { id: null, reason: "the entry has no valid who" };
  if (transport === undefined || transport === null) return { id: null, reason: NO_TRANSPORT };
  const none = { id: null, reason: `GitHub gave no id for ${reviewer.who}` };
  try {
    const { body } = await transport.rest("GET", endpoint);
    return typeof body?.node_id === "string" && body.node_id !== "" ? { id: body.node_id, reason: null } : none;
  } catch (error) {
    return error?.status === 404 ? none : { id: null, reason: String(error?.message ?? error) };
  }
}
