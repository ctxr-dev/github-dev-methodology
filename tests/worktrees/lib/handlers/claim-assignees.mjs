import { graphqlHandler } from "../../../helpers/fake-gh/gql-handler.mjs";

export const operation = "claim-assignees";

const page = (nodes) => ({ pageInfo: { hasNextPage: false, endCursor: null }, nodes });

function blockersNode(world, { owner, name }, { number }) {
  const issues = world.workItems?.issues?.[`${owner}/${name}`] ?? [];
  const issue = issues.find((candidate) => candidate.number === number);
  if (issue === undefined) return { issue: null };
  const stateOf = (id) => issues.find((candidate) => candidate.id === id);
  return {
    issue: {
      id: issue.id, number: issue.number, state: issue.state,
      blockedBy: page(issue.blockedBy.map((id) => ({ number: stateOf(id)?.number, state: stateOf(id)?.state ?? "OPEN" }))),
      assignees: page((issue.assignees ?? []).map((login) => ({ login }))),
    },
  };
}

const handler = graphqlHandler({ operation, roots: ["repository"], resolve: (root, { world, args, request }) => ({ value: blockersNode(world, args, request.graphql.variables) }) });

export const match = (request) => request.graphql?.operation === "WorkItemsBlockers";

export const handle = handler.handle;
