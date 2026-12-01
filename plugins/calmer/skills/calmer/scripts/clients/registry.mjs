import { githubHost } from "../providers/github/adapter.mjs";
import { githubIssues } from "../providers/github/work-items.mjs";

export function bindToTransport(entry, transport) {
  return Object.freeze({ ...entry, create: (options) => entry.create({ ...options, transport }) });
}

export function productionRegistry({ transport }) {
  if (transport === undefined || transport === null) throw new Error("calmer: the production registry needs a transport");
  return [bindToTransport(githubHost, transport), bindToTransport(githubIssues, transport)];
}
