import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const README = "README.md";
export const CLIENTS = Object.freeze(["claude", "codex", "omp"]);
export const INSTALL_PAGES = Object.freeze(CLIENTS.map((client) => `docs/install/${client}.md`));
export const DEV_PAGES = Object.freeze(["architecture", "ports", "providers", "config-keys", "sandbox", "release"].map((name) => `docs/dev/${name}.md`));
export const ADR_DIR = "docs/dev/adr";
export const MAX_LINES = 300;
export const FIXTURES = "tests/fixtures/docs";

export const readText = (root, path) => readFileSync(join(root, path), "utf8");

export const readJson = (root, path) => JSON.parse(readText(root, path));

export const lineCount = (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

export const flat = (text) => String(text).replace(/\s+/g, " ").trim();

export function adrPages(root) {
  const dir = join(root, ADR_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith(".md")).sort().map((name) => `${ADR_DIR}/${name}`);
}

export const docPaths = (root) => [README, ...INSTALL_PAGES, ...DEV_PAGES, ...adrPages(root)];

export function loadDocs(root, paths = docPaths(root)) {
  return paths.map((path) => ({ path, text: existsSync(join(root, path)) ? readText(root, path) : null }));
}

export const missingProblems = (docs) => docs.filter(({ text }) => text === null).map(({ path }) => `${path} is missing`);
