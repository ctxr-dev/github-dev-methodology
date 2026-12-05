import { contributeTexts } from "./approved.mjs";
import { orderProblems, say } from "./common.mjs";
import { FIXTURES, INSTALL_PAGES, flat, readJson } from "./files.mjs";
import { driftLimitProblems, falseClaimProblems, holds, limitProblems, sentenceProblems } from "./limits.mjs";
import { sectionOf, tableLines } from "./text.mjs";
import { writesTable } from "./writes.mjs";

export const clientRules = (root) => readJson(root, `${FIXTURES}/clients.json`);
export const pageRules = (root) => readJson(root, `${FIXTURES}/pages.json`);

export function clientCommandProblems(text, spec, npm, label) {
  return say(text, [...spec.install, ...spec.update, ...spec.uninstall, ...(spec.config ?? []), ...npm], label);
}

export const ompProblems = (text, rules, label) => [...orderProblems(text, [rules.omp.first, rules.omp.then], label), ...say(text, [rules.omp.fallback], label)];

export function codexUpdateProblems(text, update, label) {
  if (text === null) return [`${label} has no Codex section`];
  return orderProblems(text, update.slice(0, 2), label);
}

export function uninstallProblems(text, rules, label) {
  const { cleanupFirst, residue } = rules.readme;
  return [...say(text, [cleanupFirst, ...residue], label), ...orderProblems(text, [cleanupFirst, residue[0]], label)];
}

function titleProblems(readme, rules) {
  const title = readme.split("\n")[0] === rules.title ? [] : [`the README title is not: ${rules.title}`];
  return [...title, ...say(readme.split(/^## /m)[0], rules.host, "the first section of the README")];
}

function tokenProblems(readme, rules, root) {
  const section = sectionOf(readme, rules.readme.tokenHeading);
  if (section === null) return [`the README has no section "${rules.readme.tokenHeading}"`];
  return [...say(section, rules.readme.token, "the token section"), ...sentenceProblems(section, root, ["separate-token", "integrity-tripwire"])];
}

export function tableProblems(readme, rules) {
  const section = sectionOf(readme, rules.readme.tableHeading);
  if (section === null) return [`the README has no section "${rules.readme.tableHeading}"`];
  const wanted = writesTable();
  const same = JSON.stringify(wanted.map(flat)) === JSON.stringify(tableLines(section).map(flat));
  const table = same ? [] : [`the table of the README differs from the one that the footprint test generates; use:\n${wanted.join("\n")}`];
  return [...table, ...say(section, [rules.readme.tableLine], "the table section")];
}

export function contributeProblems(section, root) {
  if (section === null) return ["the README has no contribute section"];
  const texts = contributeTexts(root);
  const missing = texts.filter(({ text }) => !holds(section, text)).map(({ id }) => `the contribute paragraph of the README does not carry the approved text ${id}`);
  return missing.length > 0 ? missing : orderProblems(section, texts.map(({ text }) => text.slice(0, 40)), "the contribute paragraph");
}

export function readmeProblems(readme, root) {
  const rules = pageRules(root);
  const clients = clientRules(root);
  return [
    ...titleProblems(readme, rules),
    ...INSTALL_PAGES.filter((page) => !readme.includes(page)).map((page) => `the README does not link ${page}`),
    ...Object.entries(clients.clients).flatMap(([key, spec]) => clientCommandProblems(readme, spec, clients.npm, `the README (${key})`)),
    ...ompProblems(sectionOf(readme, "OMP") ?? "", rules, "the OMP section of the README"),
    ...codexUpdateProblems(sectionOf(readme, "Codex"), clients.clients.codex.update, "the Codex section of the README"),
    ...say(readme, [...rules.readme.verify, ...rules.switches], "the README"),
    ...uninstallProblems(readme, rules, "the README"),
    ...tokenProblems(readme, rules, root),
    ...tableProblems(readme, rules),
    ...contributeProblems(sectionOf(readme, rules.readme.contributeHeading), root),
    ...limitProblems(readme, root),
    ...driftLimitProblems(readme, root),
    ...falseClaimProblems(readme, root),
  ];
}
