import { DEFAULT_GITHUB_HOSTS, GITHUB_HOSTS_KEY } from "../../bootstrap.mjs";
import { createChangeHost } from "./change-host.mjs";
import { createGovernance } from "./governance.mjs";
import { guardPatterns } from "./guard/index.mjs";
import { createScopeFacts } from "./guard/scope-facts.mjs";

const none = () => [];

export function createGithubProvider({ identity, transport, severityMap = {}, members = {}, now = Date.now }) {
  if (transport === undefined || transport === null) throw new Error("calmer: the GitHub provider needs a transport from the composition root");
  return Object.freeze({
    id: "github",
    capabilities: Object.freeze(["change-host"]),
    changeHost: Object.freeze(createChangeHost({ transport, identity, severityMap, now })),
    governance: createGovernance({ transport, identity }),
    probes: none,
    contracts: none,
    ...members,
    guardPatterns,
    scopeFacts: createScopeFacts({ transport, identity, now }),
  });
}

export const githubHost = Object.freeze({
  id: "github",
  hosts: DEFAULT_GITHUB_HOSTS,
  hostsKey: GITHUB_HOSTS_KEY,
  trackerKinds: Object.freeze([]),
  guardPatterns,
  create: (options) => createGithubProvider(options),
});
