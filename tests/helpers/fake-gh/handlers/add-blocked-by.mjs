import { graphqlErrors, graphqlOk } from "../routes.mjs";

export const operation = "add-blocked-by";

export const match = (request) => request.graphql?.operation === "AddBlockedBy";

const find = (world, id) => Object.values(world.workItems?.issues ?? {}).flat().find((issue) => issue.id === id);

export function handle(request, world) {
  const input = request.graphql.variables.input ?? {};
  const issue = find(world, input.issueId);
  const blocker = find(world, input.blockingIssueId);
  if (issue === undefined || blocker === undefined) return graphqlErrors([{ type: "NOT_FOUND", message: "Could not resolve to an Issue node" }]);
  if (issue.blockedBy.includes(blocker.id)) return graphqlErrors([{ type: "UNPROCESSABLE", message: "Issue dependency already exists" }]);
  if (world.workItems.dropBlockedBy !== true) issue.blockedBy.push(blocker.id);
  return graphqlOk({ addBlockedBy: { issue: { id: issue.id } } });
}
