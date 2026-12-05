import { graphqlHandler } from "../gql-handler.mjs";
import { jsonResponse, matchPath, notFound } from "../routes.mjs";
import { nodeId, readFixture } from "../seed.mjs";

export const operation = "repository";

const ROUTE = "/repos/:owner/:repo";
const LEVELS = [["admin", "ADMIN"], ["maintain", "MAINTAIN"], ["push", "WRITE"], ["triage", "TRIAGE"]];
const viewerPermission = (permissions) => LEVELS.find(([key]) => permissions[key])?.[1] ?? "READ";

const find = (world, owner, repo) => world.repos?.[`${owner}/${repo}`] ?? null;
const ownerNode = (record) => nodeId(record.owner.type, record.owner.id);

function restBody(record) {
  const slug = `${record.owner.login}/${record.name}`;
  return {
    ...readFixture("rest/repo.json").body,
    id: record.id, node_id: nodeId("Repository", record.id), name: record.name, full_name: slug, private: record.private,
    visibility: record.private ? "private" : "public", owner: { ...record.owner, node_id: ownerNode(record) },
    html_url: `https://github.com/${slug}`, url: `https://api.github.com/repos/${slug}`, default_branch: record.default_branch,
    archived: record.archived, fork: record.fork, has_issues: record.has_issues, delete_branch_on_merge: record.delete_branch_on_merge, permissions: record.permissions,
  };
}

function graphqlSource(record) {
  const slug = `${record.owner.login}/${record.name}`;
  return {
    ...readFixture("graphql/repository.json").source,
    id: nodeId("Repository", record.id), databaseId: record.id, name: record.name, nameWithOwner: slug, url: `https://github.com/${slug}`,
    isPrivate: record.private, isArchived: record.archived, isFork: record.fork, hasIssuesEnabled: record.has_issues,
    deleteBranchOnMerge: record.delete_branch_on_merge, viewerPermission: viewerPermission(record.permissions),
    defaultBranchRef: { __typename: "Ref", name: record.default_branch },
    owner: { __typename: record.owner.type, login: record.owner.login, id: ownerNode(record) },
  };
}

const graphql = graphqlHandler({
  operation, roots: ["repository"],
  resolve(root, { world, args }) {
    const record = find(world, args.owner, args.name);
    if (record === null) return { error: { type: "NOT_FOUND", message: `Could not resolve to a Repository with the name '${args.owner}/${args.name}'.` } };
    return { value: graphqlSource(record) };
  },
});

const PULL_REQUEST_FIELD = /\bpullRequests?\b\s*[({]/;

export const match = (request) => (request.kind === "graphql" ? !PULL_REQUEST_FIELD.test(request.graphql.query) && graphql.match(request) : request.method === "GET" && matchPath(ROUTE, request.path) !== null);

export function handle(request, world, context) {
  if (request.kind === "graphql") return graphql.handle(request, world, context);
  const { owner, repo } = matchPath(ROUTE, request.path);
  const record = find(world, owner, repo);
  return record === null ? notFound() : jsonResponse(200, restBody(record));
}
