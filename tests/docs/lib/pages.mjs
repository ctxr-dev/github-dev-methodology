import { say } from "./common.mjs";
import { falseClaimProblems, sentenceProblems } from "./limits.mjs";
import { clientCommandProblems, clientRules, codexUpdateProblems, ompProblems, pageRules, uninstallProblems } from "./readme.mjs";
import { sectionOf } from "./text.mjs";
import { homeTreeBlock } from "./writes.mjs";

export function pageProblems(client, text, root) {
  const rules = pageRules(root);
  const clients = clientRules(root);
  const label = `docs/install/${client}.md`;
  const tree = homeTreeBlock();
  return [
    ...clientCommandProblems(text, clients.clients[client], clients.npm, label),
    ...say(text, [...rules.page.phrases, ...rules.switches, ...rules.readme.verify], label),
    ...(text.includes(tree) ? [] : [`${label} does not hold the home tree that the footprint test lists; use:\n${tree}`]),
    ...sentenceProblems(text, root, ["home-on-a-local-disk"]),
    ...uninstallProblems(text, rules, label),
    ...(client === "omp" ? ompProblems(text, rules, label) : []),
    ...(client === "codex" ? codexUpdateProblems(sectionOf(text, "Update"), clients.clients.codex.update, label) : []),
    ...falseClaimProblems(text, root),
  ];
}
