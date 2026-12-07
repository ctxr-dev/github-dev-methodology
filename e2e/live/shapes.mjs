import { DEFAULT_SHAPES } from "../../tests/helpers/live-guard.mjs";
import { namesOf } from "./identity.mjs";

const REPO = "repos/{repo}";
const SANDBOX = Object.freeze({ owner: "ctxr-dev", name: "calmer-e2e-sandbox" });
const lower = (text) => text.toLowerCase();
const encoded = (text) => lower(encodeURIComponent(text));

const rest = (method, path) => ({ method, path });
const read = (operation, roots, free = [], variables = SANDBOX) => ({ operation, type: "query", roots, variables, free });
const write = (operation, roots) => ({ operation, type: "mutation", roots, variables: {}, free: ["input"] });

const FIXED_REST = [
  rest("GET", `${REPO}/branches`),
  rest("GET", `${REPO}/collaborators`),
  rest("GET", `${REPO}/branches/{name}`),
  rest("PUT", `${REPO}/contents/readme.md`),
  rest("POST", `${REPO}/git/refs`),
  rest("GET", `${REPO}/pulls`),
  rest("POST", `${REPO}/pulls`),
  rest("GET", `${REPO}/pulls/{n}`),
  rest("PATCH", `${REPO}/pulls/{n}`),
  rest("POST", `${REPO}/pulls/{n}/reviews`),
  rest("PUT", `${REPO}/pulls/{n}/merge-async`),
  rest("GET", `${REPO}/collaborators/{name}/permission`),
  rest("GET", `${REPO}/stacks`),
  rest("GET", `${REPO}/rulesets`),
  rest("GET", `${REPO}/rulesets/{n}`),
  rest("POST", `${REPO}/actions/runs/{n}/rerun-failed-jobs`),
  rest("GET", `${REPO}/labels`),
  rest("POST", `${REPO}/labels`),
];

const NAMED_GRAPHQL = [
  read("WorkItemsPreflightRepo", ["viewer", "repository"], ["after"]),
  read("WorkItemsPreflightOrg", ["organization"], [], { login: SANDBOX.owner }),
  read("WorkItemsReadback", ["repository"], ["number"]),
  read("WorkItemsBlockers", ["repository"], ["number"]),
  read("WorkItemsComments", ["repository"], ["number", "after"]),
  read("WorkItemsIssues", ["repository"], ["states", "after"]),
  read("WorkItemsMarked", ["search"], ["query", "after"], {}),
  read("Snapshot", ["repository"], ["number"]),
  read("Ping", ["__typename"], [], {}),
  write("CreateIssue", ["createIssue"]),
  write("AddBlockedBy", ["addBlockedBy"]),
];

const ANONYMOUS_GRAPHQL = [
  { type: "query", roots: ["repository"], variables: SANDBOX, free: ["number", "threads", "branch", "after"] },
  write(undefined, ["addPullRequestReviewThreadReply"]),
  write(undefined, ["resolveReviewThread"]),
  write(undefined, ["requestReviewsByLogin"]),
  write(undefined, ["markPullRequestReadyForReview"]),
  write(undefined, ["dequeuePullRequest"]),
];

export function liveShapes(runId) {
  const names = namesOf(runId);
  return [
    ...DEFAULT_SHAPES,
    ...FIXED_REST,
    rest("PUT", `${REPO}/contents/${lower(names.file)}`),
    rest("PATCH", `${REPO}/labels/${encoded(names.label)}`),
    ...[names.label, names.archivedLabel].map((label) => rest("DELETE", `${REPO}/labels/${encoded(label)}`)),
    ...[names.headBranch, names.queueBranch, names.baseBranch].map((branch) => rest("DELETE", `${REPO}/git/refs/heads/${lower(branch)}`)),
    ...NAMED_GRAPHQL,
    ...ANONYMOUS_GRAPHQL,
  ];
}
