import { orderProblems, say } from "./common.mjs";
import { FIXTURES, adrPages, lineCount, readJson, readText } from "./files.mjs";
import { headingTitles } from "./text.mjs";

const RULE_KEYS = Object.freeze({ architecture: "architecture", providers: "providers", "config-keys": "configKeys", sandbox: "sandbox", release: "release" });

export function portsProblems(text, root) {
  const tip = readJson(root, `${FIXTURES}/ports-tip.json`);
  const lines = lineCount(text);
  const size = lines < tip.minLines || lines > tip.maxLines ? [`${tip.page} has ${lines} lines; a tip has ${tip.minLines} to ${tip.maxLines}`] : [];
  const banned = tip.mustNot.filter((pattern) => new RegExp(pattern, "i").test(text)).map((pattern) => `${tip.page} describes a port allocator (${pattern})`);
  return [...size, ...say(text, tip.must, tip.page), ...banned];
}

export function devPageProblems(path, text, root) {
  const name = path.replace(/^docs\/dev\//, "").replace(/\.md$/, "");
  if (name === "ports") return portsProblems(text, root);
  const rule = readJson(root, `${FIXTURES}/dev.json`)[RULE_KEYS[name]];
  if (rule === undefined) return [];
  return [...say(text, rule.phrases ?? [], path), ...(rule.order === undefined ? [] : orderProblems(text, rule.order, path))];
}

export function adrProblems(root) {
  const rules = readJson(root, `${FIXTURES}/dev.json`).adr;
  const pages = adrPages(root);
  const few = pages.length < rules.minimum ? [`docs/dev/adr holds ${pages.length} decision records; at least ${rules.minimum} are needed`] : [];
  const bare = pages.flatMap((path) => {
    const titles = headingTitles(readText(root, path));
    return rules.headings.filter((heading) => !titles.includes(heading)).map((heading) => `${path} has no "${heading}" heading`);
  });
  return [...few, ...bare];
}

export function devProblems(root, docs) {
  const pages = docs.filter(({ path, text }) => text !== null && path.startsWith("docs/dev/") && !path.startsWith("docs/dev/adr/"));
  return [...pages.flatMap(({ path, text }) => devPageProblems(path, text, root)), ...adrProblems(root)];
}
