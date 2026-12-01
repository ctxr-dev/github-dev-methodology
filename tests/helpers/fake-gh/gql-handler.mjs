import { argumentsOf, parseOperation, projectField } from "./select.mjs";
import { graphqlErrors, graphqlOk } from "./routes.mjs";

export function graphqlHandler({ operation, type = "query", roots, resolve }) {
  return {
    operation,
    match: (request) => request.graphql?.type === type && request.graphql.roots.length > 0 && request.graphql.roots.every((root) => roots.includes(root)),
    handle(request, world, context) {
      const { selections, fragments } = parseOperation(request.graphql.query);
      const projection = { fragments, variables: request.graphql.variables };
      const data = {};
      const errors = [];
      for (const node of selections.filter((candidate) => candidate.type === "field")) {
        const key = node.alias ?? node.name;
        const result = resolve(node.name, { world, context, request, args: argumentsOf(node, request.graphql.variables) });
        if (result.error === undefined) data[key] = projectField(node, result.value, projection);
        else {
          data[key] = null;
          errors.push({ ...result.error, path: [key] });
        }
      }
      return errors.length === 0 ? graphqlOk(data) : graphqlErrors(errors, data);
    },
  };
}
