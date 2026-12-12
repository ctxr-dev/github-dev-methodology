import { decide } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { protectedVerdict } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/protected.mjs";
import { FACTS, REAL_SCRIPT } from "../protected-verdict-lib.mjs";
import { PERMISSIONS, STUB_PATTERNS, withPermissions } from "./decide-kit.mjs";
import { applyCall, fillIds, previewGate } from "./preview-kit.mjs";

export const MATRIX_PATTERNS = Object.freeze([
  ...STUB_PATTERNS,
  { id: "rest-merges", form: "rest", method: "POST", route: "/repos/{owner}/{repo}/merges", class: "merge" },
  { id: "rest-merge-async", form: "rest", method: "PUT", route: "/repos/{owner}/{repo}/pulls/{n}/merge-async", class: "merge" },
  { id: "rest-thread-reply", form: "rest", method: "POST", route: "/repos/{owner}/{repo}/pulls/{n}/comments/{id}/replies", class: "pr", step: "comment" },
  { id: "gql-addPullRequestReviewThreadReply", form: "graphql", name: "addPullRequestReviewThreadReply", class: "pr", step: "comment" },
]);

export const CLIENTS = Object.freeze([
  Object.freeze({ name: "claude", client: "claude", cap: Object.freeze({ mode: "default" }) }),
  Object.freeze({ name: "codex", client: "codex", cap: Object.freeze({ mode: "bypassPermissions" }) }),
  Object.freeze({ name: "omp", client: "omp", cap: Object.freeze({ hasUI: true }) }),
]);

export const OMP_NO_SCREEN = Object.freeze({ name: "omp without a screen", client: "omp", cap: Object.freeze({ hasUI: false }) });

export const CLOSING = "If you really want it, run the same command yourself in a terminal.";

export const ACCOUNT = "/h";
export const HOME = "/h/.calmer";
export const SESSION = "/h/work/repo";
export const NO_ALIASES = Object.freeze({ readGitAliases: () => "", readGhAliases: () => "", readScript: () => ({ kind: "unreadable" }) });

export const REMOTES = Object.freeze({ origin: ["https://github.com/o/r.git"], upstream: ["git@github.com:o/r.git"], fork: ["https://github.com/someone/r.git"], mirror: ["https://github.com/o/r.git", "https://example.com/acme/widgets.git"] });

export const leasedFacts = (extra = {}) => () => ({ branch: "feat/x", detached: false, defaultBranch: "main", leased: true, remoteReading: (operand) => ({ origin: REMOTES.origin[0], push: REMOTES[operand] ?? null }), ...extra });

export const ownPull = (extra = {}) => ({ kind: "pull-request", headBranch: "feat/x", headRepo: "o/r", baseRepo: "o/r", author: "me", viewer: "me", defaultBranch: "main", headSha: "abc1234def5678", update: null, waitMet: false, checksSucceeded: 1, reviews: [], ...extra });
export const botPull = (extra = {}) => ownPull({ headBranch: "bump/x", author: "dependabot[bot]", update: "patch", waitMet: true, checksSucceeded: 2, reviews: [{ login: "alice", state: "APPROVED" }], ...extra });

export function matrixContext(extra = {}) {
  const { facts = {}, ports = {}, permissions = PERMISSIONS, setUp = true, client = CLIENTS[0], ...rest } = extra;
  return {
    client: client.client,
    cap: client.cap,
    config: { setUp, permissions },
    patterns: MATRIX_PATTERNS,
    markers: [],
    lease: { branch: "feat/x" },
    cwd: SESSION,
    home: ACCOUNT,
    calmerScript: REAL_SCRIPT,
    protectedVerdict,
    protectedFacts: { ...FACTS, ...facts },
    ports: { ...NO_ALIASES, ...ports },
    previewGate,
    ...rest,
  };
}

export async function judge(call, extra = {}) {
  return decide(call, matrixContext(extra));
}

export const decisionOf = async (call, extra) => (await judge(call, extra)).decision;
export const ruleOf = async (call, extra) => (await judge(call, extra)).rule;

export async function everyClient(call, extra = {}) {
  const answers = {};
  for (const client of CLIENTS) answers[client.name] = await judge(call, { ...extra, client });
  return answers;
}

export async function decisionsOnEveryClient(call, extra = {}) {
  return Object.fromEntries(Object.entries(await everyClient(call, extra)).map(([name, result]) => [name, result.decision]));
}

export const STRICT_PER_CLIENT = Object.freeze({ claude: "ask", codex: "deny", omp: "ask" });

export { PERMISSIONS, STUB_PATTERNS, withPermissions };

const TIP = "1".repeat(40);

export function refWorld({ tips = { "feat/x": TIP }, leases = { "feat/x": "active" }, unpushed = ["feat/x"], pins = [], values = {}, ancestors = [] } = {}) {
  const facts = {
    tip: (ref) => tips[ref.replace("refs/heads/", "")] ?? null,
    resolve: (value) => values[value] ?? tips[value.replace("refs/heads/", "")] ?? null,
    exists: (ref) => pins.some((entry) => entry.ref === ref),
    pins: () => pins,
    isAncestor: (older, newer) => older === newer || ancestors.some(([a, b]) => a === older && b === newer),
    leaseState: (branch) => leases[branch] ?? null,
    unpushed: (branch) => unpushed.includes(branch),
    branches: () => Object.keys(tips),
  };
  return () => facts;
}

const SCOPES = Object.freeze({
  git: { in: { gitFacts: leasedFacts() }, out: { gitFacts: leasedFacts({ branch: "main" }) } },
  push: { in: { gitFacts: leasedFacts() }, out: { gitFacts: leasedFacts() } },
  "own-pull": { in: { gitFacts: leasedFacts(), scopeFacts: () => ownPull() }, out: { gitFacts: leasedFacts(), scopeFacts: () => ownPull({ headRepo: "fork/r" }) } },
  "bot-pull": { in: { scopeFacts: () => botPull() }, out: { scopeFacts: () => botPull({ author: "someone" }) } },
});

export const contextOfScope = (scope, variant) => ({ ...SCOPES[scope][variant] });

export const SOLO = Object.freeze({
  permissions: withPermissions("scoped"),
  gitFacts: leasedFacts(),
  scopeFacts: () => ownPull(),
  refFacts: refWorld(),
  markers: ["openspec/pin.json"],
  calmerRepo: true,
  readFile: () => ({ kind: "file", text: "query { viewer { login } }" }),
});

export { applyCall, fillIds };
