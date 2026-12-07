import { fileURLToPath } from "node:url";
import { PING_NAME, buildPing, readDocuments } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/documents.mjs";
import { SANDBOX_SLUG } from "../identity.mjs";
import { checker, sandboxTransport } from "../kit.mjs";
import { firstLine } from "../rest.mjs";

const DOCUMENTS = fileURLToPath(new URL("../../../plugins/calmer/skills/calmer/assets/documents/", import.meta.url));

export const stacksScenario = () => ({
  name: "stacks: GET /stacks answers with a list",
  async run(ctx) {
    const { checks, check } = checker();
    const answer = await sandboxTransport(ctx.gh).rest("GET", `repos/${SANDBOX_SLUG}/stacks`);
    check("GET /stacks answered 200", answer.status === 200, `status ${answer.status}`);
    check("the stacks answer is a list", Array.isArray(answer.body));
    return { checks };
  },
});

export const documentsScenario = () => ({
  name: "documents: every shipped GraphQL document validates on the server",
  run(ctx) {
    const { checks, check } = checker();
    const documents = readDocuments(DOCUMENTS);
    check("documents are shipped", documents.length > 0, "the documents folder is empty");
    const answer = ctx.gh(["api", "graphql", "--input", "-"], { input: JSON.stringify({ query: buildPing(documents), variables: {}, operationName: PING_NAME }) });
    let body = null;
    try {
      body = JSON.parse(answer.stdout);
    } catch {
      body = null;
    }
    check("GitHub accepted the document with every shipped definition", answer.status === 0 && body?.errors === undefined, firstLine(`${answer.stderr} ${answer.stdout}`));
    check("the Ping operation ran and answered", body?.data?.__typename === "Query", firstLine(answer.stdout));
    return { checks };
  },
});
