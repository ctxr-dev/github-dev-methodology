import { readJson, readText } from "./files.mjs";
import { CLAUDE_CATALOG } from "./versions.mjs";

const OMP_PAGES = ["README.md", "docs/install/omp.md"];

export function docsPinProblems(root) {
  const source = readJson(root, CLAUDE_CATALOG).value?.plugins?.[0]?.source;
  if (typeof source !== "object" || source === null) return [];
  const pairs = Object.entries(source).map(([key, value]) => `"${key}": "${value}"`);
  return OMP_PAGES.flatMap((page) => {
    const text = readText(root, page);
    if (text === null) return [`${page} is missing`];
    return pairs.filter((pair) => !text.includes(pair)).map((pair) => `${page} does not show ${pair} of the plugin source in ${CLAUDE_CATALOG}`);
  });
}
