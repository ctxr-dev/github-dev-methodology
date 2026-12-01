import { graphqlHandler } from "../gql-handler.mjs";
import { nodeId } from "../seed.mjs";

export const operation = "repo-policy";

const OPERATIONS = ["CtViewer", "CtRepoPolicy"];
const LEVELS = [["admin", "ADMIN"], ["maintain", "MAINTAIN"], ["push", "WRITE"], ["triage", "TRIAGE"]];
const DEFAULT_POLICY = Object.freeze({ pullRequestCreationPolicy: "ALL", hasPullRequestsEnabled: true, viewerCanCreateIssues: true, forkingAllowed: true, latestRelease: "v2.0.0" });

export const viewerPermission = (permissions = {}) => LEVELS.find(([key]) => permissions[key])?.[1] ?? "READ";

function repositoryOf(world, args) {
  const record = world.repos?.[`${args.owner}/${args.name}`];
  if (record === undefined) return { error: { type: "NOT_FOUND", message: `Could not resolve to a Repository with the name '${args.owner}/${args.name}'.` } };
  const policy = { ...DEFAULT_POLICY, ...(record.policy ?? {}) };
  return {
    value: {
      nameWithOwner: `${args.owner}/${args.name}`, isArchived: record.archived, hasIssuesEnabled: record.has_issues,
      forkingAllowed: policy.forkingAllowed, viewerPermission: viewerPermission(record.permissions),
      pullRequestCreationPolicy: policy.pullRequestCreationPolicy, hasPullRequestsEnabled: policy.hasPullRequestsEnabled,
      viewerCanCreateIssues: policy.viewerCanCreateIssues, defaultBranchRef: { name: record.default_branch },
      latestRelease: policy.latestRelease === null ? null : { tagName: policy.latestRelease },
    },
  };
}

const graphql = graphqlHandler({
  operation, roots: ["viewer", "repository"],
  resolve(root, { world, args }) {
    if (root === "viewer") return { value: { id: nodeId("User", world.viewer.id), login: world.viewer.login } };
    return repositoryOf(world, args);
  },
});

export const match = (request) => OPERATIONS.includes(request.graphql?.operation) && graphql.match(request);

export const handle = (request, world, context) => graphql.handle(request, world, context);
