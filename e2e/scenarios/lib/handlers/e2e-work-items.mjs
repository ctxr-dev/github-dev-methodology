import { graphqlHandler } from "../../../../tests/helpers/fake-gh/gql-handler.mjs";
import { jsonResponse, matchPath, notFound } from "../../../../tests/helpers/fake-gh/routes.mjs";
import { nodeId } from "../../../../tests/helpers/fake-gh/seed.mjs";

export const operation = "e2e-work-items";

export const DEFAULT_TYPES = Object.freeze(["Epic", "Feature", "Task", "Bug"]);
const ASSIGNEES = "/repos/:owner/:repo/issues/:number/assignees";
const LABELS = "/repos/:owner/:repo/labels";
const EMPTY_PAGE = Object.freeze({ pageInfo: Object.freeze({ hasNextPage: false, endCursor: null }), nodes: Object.freeze([]) });

const store = (world) => (world.workItems ??= { issues: {} });
const issuesOf = (world, slug) => (store(world).issues[slug] ??= []);
const slugOf = (args) => `${args.owner}/${args.name}`;
const page = (nodes) => ({ pageInfo: { hasNextPage: false, endCursor: null }, nodes });
const typesOf = (world, owner) => (store(world).types?.[owner] ?? DEFAULT_TYPES).map((name) => ({ id: `T_${name}`, name, isEnabled: true }));
const labelNames = (world, slug) => store(world).labels?.[slug] ?? [];
const findById = (world, slug, id) => issuesOf(world, slug).find((issue) => issue.id === id) ?? null;

function nodeOf(world, slug, record) {
  const type = record.typeId === null ? undefined : typesOf(world, slug.split("/")[0]).find((entry) => entry.id === record.typeId);
  const parent = record.parentId === null ? null : findById(world, slug, record.parentId);
  return {
    id: record.id, number: record.number, url: record.url, title: record.title, state: record.state, body: record.body,
    updatedAt: record.createdAt, createdAt: record.createdAt, authorAssociation: "OWNER", author: { login: record.authorLogin },
    issueType: type === undefined ? null : { name: type.name },
    parent: parent === null ? null : { number: parent.number },
    labels: page(record.labelIds.map((id) => ({ name: String(id).replace(/^L_/, "") }))),
    blockedBy: { nodes: record.blockedBy.map((id) => ({ number: findById(world, slug, id)?.number, state: findById(world, slug, id)?.state ?? "OPEN" })) },
    assignees: page((record.assignees ?? []).map((login) => ({ login }))),
    issueFieldValues: { nodes: [] },
    comments: EMPTY_PAGE,
  };
}

function repositoryNode(world, args, request) {
  const record = world.repos?.[slugOf(args)];
  if (record === undefined) return null;
  const slug = slugOf(args);
  const variables = request.graphql.variables;
  const issue = issuesOf(world, slug).find((candidate) => candidate.number === variables.number);
  const wanted = variables.states ?? ["OPEN", "CLOSED"];
  const listed = issuesOf(world, slug).filter((candidate) => wanted.includes(candidate.state));
  return {
    id: nodeId("Repository", record.id), owner: { __typename: record.owner.type, login: record.owner.login },
    labels: page(labelNames(world, slug).map((name) => ({ id: `L_${name}`, name }))),
    issue: issue === undefined ? null : nodeOf(world, slug, issue),
    issues: page(listed.map((candidate) => nodeOf(world, slug, candidate))),
  };
}

function searchNodes(world, request) {
  const query = request.graphql.variables.query ?? "";
  const slug = /repo:(\S+)/.exec(query)?.[1];
  const marker = /"([^"]+)"/.exec(query)?.[1] ?? "";
  const mine = /author:@me/.test(query);
  return page(issuesOf(world, slug ?? "").filter((issue) => issue.body.includes(marker) && (!mine || issue.authorLogin === world.viewer.login)).map((issue) => nodeOf(world, slug, issue)));
}

function ownerNode(world, request, kind) {
  const login = request.graphql.variables.login;
  const known = Object.values(world.repos ?? {}).some((record) => record.owner.login === login);
  if (!known) return null;
  return kind === "organization" ? { issueTypes: { nodes: typesOf(world, login) }, issueFields: { nodes: [] } } : { issueTypes: null, issueFields: null };
}

const resolvers = {
  WorkItemsPreflightRepo: { roots: ["viewer", "repository"], resolve: (root, { world, args, request }) => ({ value: root === "viewer" ? { login: world.viewer.login } : repositoryNode(world, args, request) }) },
  WorkItemsPreflightOrg: { roots: ["organization"], resolve: (root, { world, request }) => ({ value: ownerNode(world, request, "organization") }) },
  WorkItemsPreflightUser: { roots: ["user"], resolve: (root, { world, request }) => ({ value: ownerNode(world, request, "user") }) },
  WorkItemsReadback: { roots: ["repository"], resolve: (root, { world, args, request }) => ({ value: repositoryNode(world, args, request) }) },
  WorkItemsBlockers: { roots: ["repository"], resolve: (root, { world, args, request }) => ({ value: repositoryNode(world, args, request) }) },
  WorkItemsIssues: { roots: ["repository"], resolve: (root, { world, args, request }) => ({ value: repositoryNode(world, args, request) }) },
  WorkItemsComments: { roots: ["repository"], resolve: (root, { world, args, request }) => ({ value: repositoryNode(world, args, request) }) },
  WorkItemsMarked: { roots: ["search"], resolve: (root, { world, request }) => ({ value: searchNodes(world, request) }) },
};

const handlers = Object.fromEntries(Object.entries(resolvers).map(([name, { roots, resolve }]) => [name, graphqlHandler({ operation: name, roots, resolve })]));

export function match(request) {
  if (request.kind === "graphql") return Object.hasOwn(handlers, request.graphql.operation ?? "");
  if (request.method === "GET") return matchPath(LABELS, request.path) !== null;
  return request.method === "POST" && matchPath(ASSIGNEES, request.path) !== null;
}

function assign(request, world) {
  const { owner, repo, number } = matchPath(ASSIGNEES, request.path);
  const slug = `${owner}/${repo}`;
  const issue = issuesOf(world, slug).find((candidate) => candidate.number === Number(number));
  if (issue === undefined) return notFound();
  issue.assignees = [...new Set([...(issue.assignees ?? []), ...(request.body?.assignees ?? [])])];
  return jsonResponse(201, { number: issue.number, assignees: issue.assignees.map((login) => ({ login })) });
}

export function handle(request, world, context) {
  if (request.kind === "graphql") return handlers[request.graphql.operation].handle(request, world, context);
  if (request.method === "POST") return assign(request, world);
  const { owner, repo } = matchPath(LABELS, request.path);
  return jsonResponse(200, labelNames(world, `${owner}/${repo}`).map((name) => ({ name, color: "ededed", description: "" })));
}
