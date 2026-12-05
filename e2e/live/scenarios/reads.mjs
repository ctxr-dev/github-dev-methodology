import { fileURLToPath } from "node:url";
import { PING_NAME, buildPing, readDocuments } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/documents.mjs";
import { SANDBOX_SLUG } from "../identity.mjs";
import { checker, sandboxTransport } from "../kit.mjs";
import { firstLine, restCall } from "../rest.mjs";

const DOCUMENTS = fileURLToPath(new URL("../../../plugins/calmer/skills/calmer/assets/documents/", import.meta.url));
const PLAN_GATED = /upgrade to github pro|upgrade your plan|make this repository public/i;

const readRulesets = (ctx) => restCall(ctx.gh)("GET", `repos/${SANDBOX_SLUG}/rulesets`);
const gated = (answer) => !answer.ok && PLAN_GATED.test(answer.text);

export const rulesetsScenario = () => ({
  name: "rulesets: the repository rulesets are readable",
  run(ctx) {
    const answer = readRulesets(ctx);
    if (gated(answer)) return { unavailable: firstLine(answer.text) };
    const { checks, check } = checker();
    check("the rulesets read was answered", answer.ok, firstLine(answer.text));
    check("the rulesets read returned a list", Array.isArray(answer.data));
    return { checks };
  },
});

export const mergeQueueScenario = () => ({
  name: "merge queue: a pull request is queued by a ruleset with a merge queue rule",
  run(ctx) {
    const answer = readRulesets(ctx);
    if (gated(answer)) return { unavailable: firstLine(answer.text) };
    if (!answer.ok) return { checks: [{ name: "the rulesets read was answered", ok: false, detail: firstLine(answer.text) }] };
    return { unavailable: "the sandbox can read rulesets now, but this run creates none, so no queue step ran" };
  },
});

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
