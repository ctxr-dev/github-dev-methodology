import assert from "node:assert/strict";
import { test } from "node:test";
import { docsPinProblems } from "./lib/docs-pin.mjs";
import { ROOT, VERSION, makeRoot } from "./lib/tree.mjs";

const README = "README.md";
const OMP_PAGE = "docs/install/omp.md";
const CATALOG = ".claude-plugin/marketplace.json";

const pinText = ({ source = "git-subdir", url = "https://github.com/ctxr-dev/calmer.git", path = "plugins/calmer", ref = `v${VERSION}` } = {}) => (
  `{"source": "${source}", "url": "${url}", "path": "${path}", "ref": "${ref}"}`
);
const page = (text) => `Add the marketplace first. The catalog pins the plugin with \`${text}\`.\n`;
const pages = (readmeText, ompText = readmeText) => ({ [README]: page(readmeText), [OMP_PAGE]: page(ompText) });
const lacks = (path, pair) => `${path} does not show ${pair} of the plugin source in ${CATALOG}`;

test("the README and the OMP page of this repository show the plugin source of the Claude catalog", () => {
  assert.deepEqual(docsPinProblems(ROOT), []);
});

test("two pages that show the object form of the catalog have no problem", (t) => {
  assert.deepEqual(docsPinProblems(makeRoot(t, pages(pinText()))), []);
});

test("pages that show the github form for a plugin that lives in a folder are named, key by key", (t) => {
  const github = '{"source": "github", "repo": "ctxr-dev/calmer", "ref": "v2.0.0"}';
  const expected = [README, OMP_PAGE].flatMap((path) => [
    lacks(path, '"source": "git-subdir"'),
    lacks(path, '"url": "https://github.com/ctxr-dev/calmer.git"'),
    lacks(path, '"path": "plugins/calmer"'),
  ]);
  assert.deepEqual(docsPinProblems(makeRoot(t, pages(github))), expected);
});

test("a page that shows another tag than the catalog is named", (t) => {
  const root = makeRoot(t, pages(pinText(), pinText({ ref: "v1.0.1" })));
  assert.deepEqual(docsPinProblems(root), [lacks(OMP_PAGE, `"ref": "v${VERSION}"`)]);
});

test("a page that is missing is named", (t) => {
  const root = makeRoot(t, { [README]: page(pinText()) });
  assert.deepEqual(docsPinProblems(root), [`${OMP_PAGE} is missing`]);
});

test("a catalog that cannot be read is left to the catalog check, so no problem is said twice", (t) => {
  assert.deepEqual(docsPinProblems(makeRoot(t, { [CATALOG]: null })), []);
});
