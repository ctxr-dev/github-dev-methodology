import { graphqlHandler } from "../gql-handler.mjs";

export const operation = "thread-reply";

const graphql = graphqlHandler({
  operation,
  type: "mutation",
  roots: ["addPullRequestReviewThreadReply"],
  resolve(root, { world, args }) {
    const id = args.input?.pullRequestReviewThreadId;
    const thread = world.threads?.[id];
    if (thread === undefined) return { error: { type: "NOT_FOUND", message: `Could not resolve to a node with the global id of '${id}'.` } };
    const comment = { id: `${id}-C${thread.comments.length + 1}`, body: args.input.body };
    comment.url = `https://github.com/${thread.repo}/pull/${thread.number}#discussion_${comment.id}`;
    thread.comments.push(comment);
    return { value: { comment: { id: comment.id, url: comment.url } } };
  },
});

export const match = (request) => graphql.match(request);
export const handle = (request, world, context) => graphql.handle(request, world, context);
