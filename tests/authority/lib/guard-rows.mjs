import { decide } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { guardPatterns } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { contextOf, withPermissions } from "./decide-kit.mjs";

export const ANSWERS = ["scoped", "ask", "never"];

const optionsOf = (row) => (row.when ?? []).map((entry) => `--${entry.optionAny[0]}`).join(" ");
const graphqlCommand = (row) => `gh api graphql -f query='mutation { ${row.name}(input: {}) { clientMutationId } }'`;
const restCommand = (row) => `gh api -X ${row.method} ${row.route.replace(/\{[^}]+\}/g, "1")}`;

export const rowsOf = (form, cls) => guardPatterns().filter((row) => row.form === form && row.class === cls && row.deny === undefined);

export const commandOf = (row) => ({ gh: () => `gh ${row.path} o/r ${optionsOf(row)}`.trim(), graphql: () => graphqlCommand(row), rest: () => restCommand(row) })[row.form]();

export const judge = (text, answer, extra = {}) => decide(text, contextOf({ patterns: guardPatterns(), permissions: withPermissions(answer), ...extra }));

export async function decisionsOf(rows) {
  const seen = [];
  for (const answer of ANSWERS) for (const row of rows) seen.push({ id: row.id, answer, result: await judge(commandOf(row), answer) });
  return seen;
}
