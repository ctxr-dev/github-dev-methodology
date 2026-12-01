import { UPSTREAM_METHODS, UPSTREAM_TARGET } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

export const FAKE_VIEWER = Object.freeze({ id: "u1", login: "contributor", kind: "human", association: "none", writeAccess: false });

export function createFakeUpstream({ viewer = FAKE_VIEWER, policy = { forkingAllowed: true, issuesEnabled: true }, found = [] } = {}) {
  const calls = [];
  const handlers = {
    viewer: () => viewer,
    repoPolicy: () => policy,
    fork: () => ({ forked: true, repo: `${viewer.login}/calmer` }),
    push: (branch) => ({ pushed: true, branch }),
    createPull: (draft) => ({ number: 1, url: `https://${UPSTREAM_TARGET}/pull/1`, title: draft?.title ?? null }),
    createIssue: (draft) => ({ number: 2, url: `https://${UPSTREAM_TARGET}/issues/2`, title: draft?.title ?? null }),
    search: () => found,
  };
  const port = { target: UPSTREAM_TARGET, calls };
  for (const name of UPSTREAM_METHODS) {
    port[name] = async (...args) => {
      calls.push({ name, args });
      return handlers[name](...args);
    };
  }
  return port;
}
