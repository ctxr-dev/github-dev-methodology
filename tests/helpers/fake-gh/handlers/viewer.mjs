import { graphqlHandler } from "../gql-handler.mjs";
import { jsonResponse } from "../routes.mjs";
import { nodeId, readFixture } from "../seed.mjs";

export const operation = "viewer";

const restBody = (viewer) => ({
  ...readFixture("rest/user.json").body,
  login: viewer.login, id: viewer.id, node_id: nodeId("User", viewer.id), name: viewer.name, email: viewer.email,
  html_url: `https://github.com/${viewer.login}`, url: `https://api.github.com/users/${viewer.login}`,
});

const graphqlSource = (viewer) => ({
  ...readFixture("graphql/viewer.json").source,
  login: viewer.login, id: nodeId("User", viewer.id), databaseId: viewer.id, name: viewer.name, url: `https://github.com/${viewer.login}`,
});

const graphql = graphqlHandler({ operation, roots: ["viewer"], resolve: (root, { world }) => ({ value: graphqlSource(world.viewer) }) });

export const match = (request) => (request.kind === "graphql" ? graphql.match(request) : request.method === "GET" && request.path === "/user");

export function handle(request, world, context) {
  if (request.kind === "graphql") return graphql.handle(request, world, context);
  return jsonResponse(200, restBody(world.viewer));
}
