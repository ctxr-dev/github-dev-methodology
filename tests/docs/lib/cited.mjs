import { existsSync } from "node:fs";
import { join } from "node:path";
import { EVERYDAY, MAINTENANCE } from "../../../plugins/calmer/skills/calmer/scripts/commands/help.mjs";
import { commandProblems, pathProblems } from "../../../plugins/calmer/skills/calmer/scripts/core/prose-claims/claims.mjs";
import { productForms } from "../../../plugins/calmer/skills/calmer/scripts/core/prose-claims/forms.mjs";

const COMMANDS = "plugins/calmer/skills/calmer/scripts/commands";

export const productFormsFor = (root) => productForms({ commandsDir: join(root, COMMANDS), everyday: EVERYDAY, maintenance: MAINTENANCE, extra: ["help", "split"] });

export function citedProblems(docs, root, forms) {
  return docs
    .filter(({ text }) => text !== null)
    .flatMap(({ path, text }) => [...commandProblems(text, forms), ...pathProblems(text, { bases: [root], exists: existsSync })].map((problem) => `${path} ${problem}`));
}
