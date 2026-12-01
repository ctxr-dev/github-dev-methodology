import { UPSTREAM_METHODS } from "../../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

export const WRITE_METHODS = Object.freeze(["fork", "push", "createPull", "createIssue"]);
export const NOREPLY = "7+alice@users.noreply.github.com";
export const REPORT_URL = "https://github.com/ctxr-dev/calmer/security/advisories/new";

export const VIEWER = Object.freeze({ login: "alice", noreply: NOREPLY, tokenKind: "classic", permission: "read", fork: Object.freeze({ state: "missing", repo: "alice/calmer", reason: null }) });
export const POLICY = Object.freeze({ repo: "ctxr-dev/calmer", permission: "read", archived: false, pullRequests: "open", issues: "open", defaultBranch: "main", baseTip: "a".repeat(40), latestRelease: "v1.0.1", reportUrl: REPORT_URL });

export function fakeUpstream({ viewer = {}, policy = {}, search = null, failing = {}, pull = {}, issue = {} } = {}) {
  const calls = [];
  const state = { viewer: { ...VIEWER, ...viewer }, policy: { ...POLICY, ...policy } };
  const answer = async (method, args, make) => {
    calls.push({ method, args });
    if (failing[method] !== undefined) throw failing[method];
    return make();
  };
  const port = {
    target: "github.com/ctxr-dev/calmer",
    viewer: () => answer("viewer", undefined, () => state.viewer),
    repoPolicy: () => answer("repoPolicy", undefined, () => state.policy),
    fork: () => answer("fork", undefined, () => ({ repo: "alice/calmer", url: "https://github.com/alice/calmer", created: true })),
    push: (args) => answer("push", args, () => ({ repo: "alice/calmer", branch: args.branch, sha: args.sha, pushed: true })),
    createPull: (args) => answer("createPull", args, async () => {
      const made = { number: 77, url: "https://github.com/ctxr-dev/calmer/pull/77", ...pull };
      await args.onPosted?.({ number: made.number, url: made.url });
      return { kind: "pull", number: made.number, url: made.url, state: "open", draft: args.draft, created: true, ...pull };
    }),
    createIssue: (args) => answer("createIssue", args, async () => {
      const made = { number: 12, url: "https://github.com/ctxr-dev/calmer/issues/12", ...issue };
      await args.onPosted?.({ number: made.number, url: made.url });
      return { kind: "issue", number: made.number, url: made.url, state: "open", created: true, ...issue };
    }),
    search: (args) => answer("search", args, () => (typeof search === "function" ? search(args) : (search ?? []))),
  };
  for (const name of UPSTREAM_METHODS) if (typeof port[name] !== "function") throw new Error(`the fake upstream lacks ${name}`);
  return Object.assign(port, { calls, writes: () => calls.filter((call) => WRITE_METHODS.includes(call.method)), state });
}
