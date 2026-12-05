import { graphqlHandler } from "../gql-handler.mjs";

export const operation = "merge-queue-entry";

const QUEUE_FIELD = /\bmergeQueueEntry\b/;

const graphql = graphqlHandler({
  operation,
  roots: ["viewer", "repository"],
  resolve(root, { world, request, args }) {
    if (root === "viewer") return { value: { login: world.viewer?.login ?? world.auth?.login ?? null } };
    const pulls = world.mergeQueue?.[`${args.owner}/${args.name}`];
    if (pulls === undefined) return { error: { type: "NOT_FOUND", message: `Could not resolve to a Repository with the name '${args.owner}/${args.name}'.` } };
    const { number, branch } = request.graphql.variables;
    if (branch !== undefined) return { value: { pullRequests: { nodes: Object.values(pulls).filter((pull) => pull.headRefName === branch) } } };
    return { value: { pullRequest: pulls[number] ?? null } };
  },
});

export const match = (request) => request.kind === "graphql" && QUEUE_FIELD.test(request.graphql.query) && graphql.match(request);
export const handle = (request, world, context) => graphql.handle(request, world, context);
