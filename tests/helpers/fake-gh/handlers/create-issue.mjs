import { graphqlErrors, graphqlOk, jsonResponse } from "../routes.mjs";
import { nodeId } from "../seed.mjs";

export const operation = "create-issue";

export const match = (request) => request.graphql?.operation === "CreateIssue";

const slugOf = (world, repositoryId) => Object.entries(world.repos ?? {}).find(([, record]) => nodeId("Repository", record.id) === repositoryId)?.[0];

export function handle(request, world, context) {
  const input = request.graphql.variables.input ?? {};
  const slug = slugOf(world, input.repositoryId);
  if (slug === undefined) return graphqlErrors([{ type: "NOT_FOUND", message: "Could not resolve to a Repository node" }]);
  if (typeof input.title !== "string" || input.title.trim() === "") return graphqlErrors([{ type: "UNPROCESSABLE", message: "Title can't be blank" }]);
  const store = (world.workItems ??= { issues: {} });
  const issues = (store.issues[slug] ??= []);
  const dropped = store.dropFields ?? [];
  const number = issues.length + 1;
  const issue = {
    id: nodeId("Issue", context.nextId()), number, url: `https://github.com/${slug}/issues/${number}`, title: input.title, body: input.body ?? "", state: "OPEN",
    authorLogin: world.viewer?.login ?? "unknown", typeId: input.issueTypeId ?? null, parentId: input.parentIssueId ?? null, labelIds: input.labelIds ?? [],
    projectIds: input.projectV2Ids ?? [], fieldValues: (input.issueFields ?? []).filter((field) => !dropped.includes(field.fieldId)), blockedBy: [], createdAt: context.now(),
  };
  issues.push(issue);
  if ((store.loseResponses ?? 0) > 0) {
    store.loseResponses -= 1;
    return jsonResponse(502, { message: "Bad Gateway" });
  }
  return graphqlOk({ createIssue: { issue: { id: issue.id, number, url: issue.url } } });
}
