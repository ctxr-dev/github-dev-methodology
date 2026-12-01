import { graphqlOk } from "../../../../tests/helpers/fake-gh/routes.mjs";

export const operation = "e2e-ping";

export const match = (request) => request.graphql?.operation === "Ping";

export const handle = () => graphqlOk({ __typename: "Query" });
