import { tokenize } from "./graphql.mjs";
import { matchPath } from "./routes.mjs";

const APPROVE = "APPROVE";
const REVIEW_WRITES = ["addPullRequestReview", "submitPullRequestReview"];
const DISMISS_ROUTE = "/repos/:owner/:repo/pulls/:number/reviews/:id/dismissals";
const REVIEW_ROUTES = ["/repos/:owner/:repo/pulls/:number/reviews", "/repos/:owner/:repo/pulls/:number/reviews/:id/events"];
const REF_ROUTE = /^\/repos\/[^/]+\/[^/]+\/git\/refs\/.+$/;

const isApprove = (value) => typeof value === "string" && value.toUpperCase() === APPROVE;

function holds(value, key, accepts) {
  if (Array.isArray(value)) return value.some((item) => holds(item, key, accepts));
  if (value === null || typeof value !== "object") return false;
  return Object.entries(value).some(([name, inner]) => (name === key && accepts(inner)) || holds(inner, key, accepts));
}

function literalPairs(query) {
  const tokens = tokenize(query);
  return tokens.flatMap((token, index) => (token.kind === "name" && tokens[index + 1]?.value === ":" && tokens[index + 2] ? [[token.value, tokens[index + 2].value]] : []));
}

const FILE_CHANGES = ["additions", "deletions"];

function isEmptyCommit({ roots, variables, query }) {
  if (!roots.includes("createCommitOnBranch")) return false;
  const written = tokenize(query).some((token) => token.kind === "name" && FILE_CHANGES.includes(token.value));
  const supplied = FILE_CHANGES.some((name) => holds(variables, name, (value) => !Array.isArray(value) || value.length > 0));
  return !written && !supplied;
}

function graphqlReason({ roots, variables, query }) {
  if (roots.includes("dismissPullRequestReview")) return "dismissPullRequestReview: an agent never dismisses a review";
  const writes = roots.filter((root) => REVIEW_WRITES.includes(root));
  const approving = holds(variables, "event", isApprove) || literalPairs(query).some(([name, value]) => name === "event" && isApprove(value));
  if (writes.length > 0 && approving) return `${writes[0]} with the event APPROVE: an agent never approves`;
  if (roots.includes("updateRef") && (holds(variables, "force", (value) => value === true) || literalPairs(query).some(([name, value]) => name === "force" && value === "true"))) {
    return "updateRef with force: an agent never force-updates a ref";
  }
  if (isEmptyCommit({ roots, variables, query })) return "createCommitOnBranch with no file change: an agent never makes an empty commit";
  return null;
}

function restReason({ method, path, body }) {
  if (method === "PUT" && matchPath(DISMISS_ROUTE, path) !== null) return "a review dismissal: an agent never dismisses a review";
  if (method === "POST" && REVIEW_ROUTES.some((route) => matchPath(route, path) !== null) && isApprove(body?.event)) return "a review with the event APPROVE: an agent never approves";
  if (method === "PATCH" && REF_ROUTE.test(path) && body?.force === true) return "a ref update with force: an agent never force-updates a ref";
  return null;
}

export function forbiddenReason(request) {
  return request.kind === "graphql" ? graphqlReason(request.graphql) : restReason(request);
}
