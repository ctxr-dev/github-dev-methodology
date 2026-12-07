import { graphqlHandler } from "../gql-handler.mjs";

export const operation = "merge-queue-entry";

const QUEUE_FIELD = /\bmergeQueueEntry\b/;

function stateOf(pull) {
  if (pull.merged === true) return "MERGED";
  return pull.state === "closed" ? "CLOSED" : "OPEN";
}

const fromContribution = (pull) => ({
  number: pull.number, url: pull.html_url, title: pull.title, state: stateOf(pull), headRefName: pull.headRef, headRefOid: null,
  isInMergeQueue: false, isCrossRepository: true, mergeQueueEntry: null, author: { login: pull.creator },
});

function pullsOf(world, slug) {
  if (world.mergeQueue?.[slug] !== undefined) return world.mergeQueue[slug];
  const made = world.contrib?.pulls?.[slug];
  return made === undefined ? undefined : Object.fromEntries(made.map((pull) => [pull.number, fromContribution(pull)]));
}

const graphql = graphqlHandler({
  operation,
  roots: ["viewer", "repository"],
  resolve(root, { world, request, args }) {
    if (root === "viewer") return { value: { login: world.viewer?.login ?? null } };
    const pulls = pullsOf(world, `${args.owner}/${args.name}`);
    if (pulls === undefined) return { error: { type: "NOT_FOUND", message: `Could not resolve to a Repository with the name '${args.owner}/${args.name}'.` } };
    const { number, branch } = request.graphql.variables;
    if (branch !== undefined) return { value: { pullRequests: { nodes: Object.values(pulls).filter((pull) => pull.headRefName === branch) } } };
    return { value: { pullRequest: pulls[number] ?? null } };
  },
});

export const match = (request) => request.kind === "graphql" && QUEUE_FIELD.test(request.graphql.query) && graphql.match(request);
export const handle = (request, world, context) => graphql.handle(request, world, context);
