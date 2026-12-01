import { globRegExp } from "./glob.mjs";

const OWNER = /^@[\w.-]+(?:\/[\w.-]+)?$/;

export function parseCodeowners(text) {
  const rules = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.replace(/^\s*#.*$/, "").replace(/\s+#.*$/, "").trim();
    if (line === "") continue;
    const [pattern, ...owners] = line.split(/\s+/);
    rules.push({ match: globRegExp(pattern), owners: owners.filter((owner) => OWNER.test(owner)).map((owner) => owner.slice(1)) });
  }
  return rules;
}

export function ownersOfPaths(rules, paths) {
  const found = new Set();
  for (const path of paths) {
    const last = rules.findLast((rule) => rule.match.test(path));
    for (const owner of last?.owners ?? []) found.add(owner);
  }
  return [...found];
}
