import { graphqlHandler } from "../gql-handler.mjs";

export const operation = "thread-resolve";

const graphql = graphqlHandler({
  operation,
  type: "mutation",
  roots: ["resolveReviewThread", "unresolveReviewThread"],
  resolve(root, { world, args }) {
    const id = args.input?.threadId;
    const thread = world.threads?.[id];
    if (thread === undefined) return { error: { type: "NOT_FOUND", message: `Could not resolve to a node with the global id of '${id}'.` } };
    thread.isResolved = root === "resolveReviewThread";
    return { value: { thread: { id, isResolved: thread.isResolved } } };
  },
});

export const match = (request) => graphql.match(request);
export const handle = (request, world, context) => graphql.handle(request, world, context);
