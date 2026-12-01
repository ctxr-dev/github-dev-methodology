import { CLIENTS, MAX_LINES, README, lineCount, loadDocs, missingProblems, readJson } from "./files.mjs";
import { citedProblems, productFormsFor } from "./cited.mjs";
import { devProblems } from "./dev.mjs";
import { pageProblems } from "./pages.mjs";
import { clientRules, readmeProblems } from "./readme.mjs";

export const capProblems = (docs) => docs.filter(({ text }) => text !== null && lineCount(text) > MAX_LINES).map(({ path, text }) => `${path} has ${lineCount(text)} lines; the cap is ${MAX_LINES}`);

const parts = (tag) => tag.slice(1).split(".").map(Number);

function older(tag, other) {
  const [left, right] = [parts(tag), parts(other)];
  const at = left.findIndex((number, index) => number !== right[index]);
  return at !== -1 && left[at] < right[at];
}

export function tagProblems(root) {
  const { tag, clients } = clientRules(root);
  const version = readJson(root, "package.json").version;
  const stray = Object.entries(clients).flatMap(([key, spec]) => spec.install.filter((line) => /v\d+\.\d+\.\d+/.test(line) && !line.includes(tag)).map((line) => `${key}: ${line} does not name ${tag}`));
  return [...stray, ...(older(tag, `v${version}`) ? [`the docs install from ${tag}, which is older than the package version ${version}`] : [])];
}

export function docProblems(root, { forms = productFormsFor(root) } = {}) {
  const docs = loadDocs(root);
  const textOf = (path) => docs.find((doc) => doc.path === path).text;
  return [
    ...missingProblems(docs),
    ...capProblems(docs),
    ...(textOf(README) === null ? [] : readmeProblems(textOf(README), root)),
    ...CLIENTS.flatMap((client) => (textOf(`docs/install/${client}.md`) === null ? [] : pageProblems(client, textOf(`docs/install/${client}.md`), root))),
    ...devProblems(root, docs),
    ...citedProblems(docs, root, forms),
    ...tagProblems(root),
  ];
}
